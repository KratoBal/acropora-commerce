/**
 * THE ORDER'S OWN DISCOUNT OVER ITS NEW LINES (card 8580f7f4). Measured on a local shop 2026-12-25 (Medusa 2.24.2): an order edit
 * leaves each line's discount as it was, so a 10% coupon on three pieces stayed at three pieces' discount after one was removed
 * (15%, and 30% with two removed), and a fixed coupon lost the removed line's share. Medusa's own recalculation
 * (`carry_over_promotions`) is no answer: it drops a coupon that was switched off since, and adds an automatic one that started
 * since. So the recalculation reads only what the ORDER holds and the coupon's kind:
 *
 *   - a percentage keeps its rate on the line; limited to some pieces (`max_quantity`), on as many pieces as the limit allows;
 *   - a fixed sum per piece (`each`) is never more than the sum times the pieces;
 *   - a fixed sum over the order (`across`, `once`) stays that sum, spread over the lines that had it, never more than they cost;
 *   - a buy-get reward and a coupon no longer readable are never more than their line costs (the line's share by pieces).
 *
 * The piece limit of a percentage coupon allocated `once` holds for the whole order, so after a partial reduction its discount
 * can come out smaller than it should.
 *
 * A line added by the edit gets none, as before. No rule of the coupon is checked again (a minimum cart value among them: the
 * order met it when it was placed).
 */
export type Adjustment = {
  amount: number
  promotion_id?: string | null
  code?: string | null
  description?: string | null
  provider_id?: string | null
  is_tax_inclusive?: boolean
}

export type DiscountedLine = { id: string; quantity: number; unit_price: number; adjustments: Adjustment[] }
export type NewLine = { id: string; quantity: number; unit_price: number }

export type PromotionKind = {
  type?: string | null
  application_method?: {
    type?: string | null
    allocation?: string | null
    value?: number | null
    max_quantity?: number | null
  } | null
}

export type LineAdjustments = { id: string; adjustments: (Adjustment & { item_id: string })[] }

type Rule = "rate" | "per_piece" | "one_sum"

const ruleOf = (promotion: PromotionKind | undefined): Rule => {
  const method = promotion?.application_method
  if (!method || promotion?.type === "buyget" || method.type !== "fixed") return "rate"
  return method.allocation === "each" ? "per_piece" : "one_sum"
}

/** Whole forints in proportion to the weights, adding up to `total` exactly (largest remainders first). */
const spread = (total: number, weights: number[]): number[] => {
  const sum = weights.reduce((a, b) => a + b, 0)
  const exact = weights.map((weight) => (total * weight) / sum)
  const shares = exact.map(Math.floor)
  let left = total - shares.reduce((a, b) => a + b, 0)
  for (const { index } of exact.map((value, index) => ({ index, rest: value - Math.floor(value) })).sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break
    shares[index] += 1
    left -= 1
  }
  return shares
}

const keyOf = (adjustment: Adjustment) => adjustment.promotion_id ?? `code:${adjustment.code ?? ""}`

/**
 * The lines whose discount has to change, with their whole new list. A line not in the result keeps what it has. `lines`: the
 * order as it stands; `after`: its lines as the edit would leave them. `rewrite`: every discounted line left is answered, for an
 * edit that already carries an earlier answer (the later one wins, so a change taken back has to be written too).
 */
export const discountsAfterEdit = (
  lines: readonly DiscountedLine[],
  after: readonly NewLine[],
  promotions: ReadonlyMap<string, PromotionKind>,
  rewrite = false
): LineAdjustments[] => {
  const next = new Map(after.map((line) => [line.id, line]))
  const kept = lines.filter((line) => (next.get(line.id)?.quantity ?? 0) > 0 && line.adjustments.length)
  const changed = lines.some((line) => {
    const now = next.get(line.id)
    return line.adjustments.length > 0 && (now?.quantity !== line.quantity || now.unit_price !== line.unit_price)
  })
  if (!changed && !rewrite) return []

  // line by line first (rates and per-piece sums), then the one sums over what is left of each line
  const result = new Map<string, number[]>(kept.map((line) => [line.id, line.adjustments.map(() => 0)]))
  const left = new Map(kept.map((line) => [line.id, next.get(line.id)!.unit_price * next.get(line.id)!.quantity]))
  const take = (id: string, index: number, wanted: number) => {
    const amount = Math.max(0, Math.min(Math.round(wanted), Math.floor(left.get(id)!)))
    result.get(id)![index] = amount
    left.set(id, left.get(id)! - amount)
  }

  const keep = (id: string, index: number, amount: number) => {
    result.get(id)![index] = amount
    left.set(id, left.get(id)! - amount)
  }

  const sums = new Map<string, { total: number; on: { id: string; index: number }[] }>()
  // every line that ever had a one-sum coupon counts into its total, the removed ones too
  for (const line of lines)
    line.adjustments.forEach((adjustment) => {
      const promotion = promotions.get(adjustment.promotion_id ?? "")
      if (ruleOf(promotion) !== "one_sum") return
      const sum = sums.get(keyOf(adjustment)) ?? { total: 0, on: [] }
      sum.total += adjustment.amount
      sums.set(keyOf(adjustment), sum)
    })

  for (const line of kept) {
    const now = next.get(line.id)!
    const same = now.quantity === line.quantity && now.unit_price === line.unit_price
    line.adjustments.forEach((adjustment, index) => {
      const promotion = promotions.get(adjustment.promotion_id ?? "")
      const rule = ruleOf(promotion)
      if (rule === "one_sum") {
        sums.get(keyOf(adjustment))!.on.push({ id: line.id, index })
        return
      }
      // a line the edit does not touch keeps its discount to the fraction: rounding is for what is recalculated
      if (same) return keep(line.id, index, adjustment.amount)
      const byPieces = (adjustment.amount * now.quantity) / line.quantity
      if (rule === "rate") {
        const limit = promotion?.type !== "buyget" && promotion?.application_method?.type === "percentage" ? promotion.application_method.max_quantity : null
        // limited to some pieces, the discount sits on those only: taking a piece that had none changes nothing
        const amount = limit ? (adjustment.amount * Math.min(now.quantity, limit)) / Math.min(line.quantity, limit) : byPieces
        return take(line.id, index, (amount * now.unit_price) / line.unit_price)
      }
      const each = Number(promotion!.application_method!.value ?? 0)
      const most = promotion!.application_method!.max_quantity ?? now.quantity
      const full = each * Math.min(now.quantity, most)
      take(line.id, index, now.quantity < line.quantity ? Math.min(adjustment.amount, full) : full)
    })
  }

  for (const { total, on } of sums.values()) {
    if (!on.length) continue
    const room = on.map(({ id }) => Math.floor(left.get(id)!))
    const fits = Math.min(Math.round(total), room.reduce((a, b) => a + b, 0))
    const shares = fits > 0 ? spread(fits, room) : room.map(() => 0)
    on.forEach(({ id, index }, i) => take(id, index, shares[i]))
  }

  return kept
    .filter((line) => rewrite || line.adjustments.some((adjustment, index) => adjustment.amount !== result.get(line.id)![index]))
    .map((line) => ({
      id: line.id,
      adjustments: line.adjustments
        .map((adjustment, index) => ({ ...adjustment, item_id: line.id, amount: result.get(line.id)![index]! }))
        .filter((adjustment) => adjustment.amount > 0),
    }))
}
