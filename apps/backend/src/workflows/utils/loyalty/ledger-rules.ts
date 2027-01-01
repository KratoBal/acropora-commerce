import { MedusaError } from "@medusajs/framework/utils"

import { sumPoints } from "../../../modules/loyalty/balance"
import type { LoyaltyEntryRow, NewLoyaltyEntry } from "../../../modules/loyalty/service"
import { LOYALTY_NO_BALANCE_MESSAGE, loyaltyRefused } from "./loyalty-credit"

/**
 * THE REDEMPTION RULES OF THE POINTS LEDGER, over an injected transaction, so they are measured without a database
 * (the module binds them to its transaction: `LoyaltyModuleService.redeemPoints` and the two below). Same shape as the
 * gift card's redeem, void and refund, with the ledger's difference: there is no balance column, the balance is the sum
 * of the customer's rows, so "taking" is a negative row and "giving back" is either deleting that row (a completion that
 * rolled back) or a positive row (an order that was cancelled).
 *
 * THE KEYS. A redemption's reference is `redeem:<cart>`; a cancellation's is `reverse:<cart>`. The unique index on the
 * reference (live rows only) is the referee: the same cart redeems once, and a repeated completion or event stores
 * nothing twice.
 */
export type LedgerTx = {
  /** Serializes one customer's movements for the rest of the transaction (an advisory lock: there is no balance row). */
  lock(customerId: string): Promise<void>
  /** The customer's live rows. */
  rows(customerId: string): Promise<LoyaltyEntryRow[]>
  byReference(reference: string): Promise<LoyaltyEntryRow | null>
  create(input: NewLoyaltyEntry): Promise<LoyaltyEntryRow>
  /** Soft-deletes a row: it stops counting, and its reference is free again. */
  remove(id: string): Promise<void>
}

export const redeemReference = (cartId: string) => `redeem:${cartId}`
export const reverseReference = (cartId: string) => `reverse:${cartId}`
/** What went back because the order got cheaper than its points: one row per order version that recorded it (card b5677bad). */
export const surplusReference = (cartId: string, version: number) => `surplus:${cartId}:v${version}`
/** The points of a cart's redemption already given back as a surplus. */
const surplusOf = (rows: LoyaltyEntryRow[], cartId: string): number =>
  sumPoints(rows.filter((row) => row.reference?.startsWith(`surplus:${cartId}:v`)))
export const accrueReference = (orderId: string) => `accrue:${orderId}`
export type BonusKind = "signup" | "newsletter"
export const bonusReference = (kind: BonusKind, customerId: string) => `bonus:${kind}:${customerId}`
/**
 * A transfer's keys: the guest and the guest's NEWEST row at the time of the transfer. The same guest can hand over again when
 * new points landed on it later (each sweep has its own newest row), and the same sweep sent twice stores nothing twice. The
 * first transfers (#925) were keyed by the guest alone (`transfer:<guest>`); `transferInFor` reads both shapes.
 */
export const transferOutReference = (fromCustomerId: string, newestRowId: string) => `transfer:${fromCustomerId}:${newestRowId}`
export const transferInReference = (fromCustomerId: string, newestRowId: string) => `transfer-in:${fromCustomerId}:${newestRowId}`
/** The in-row key that answers an out-row key, in either shape (`transfer:<guest>` or `transfer:<guest>:<row>`). */
export const transferInFor = (outReference: string) => `transfer-in:${outReference.slice("transfer:".length)}`

const wholePositive = (points: number) => {
  if (!Number.isInteger(points) || points < 1)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "A pontszám pozitív egész szám kell legyen.")
}

/**
 * TAKES THE POINTS when the cart becomes an order. Refused (the customer's message) when the balance does not cover it.
 * An earlier redemption of the same cart with the same points is a repeat: nothing is taken again. One with OTHER points
 * (a completion that took X died before its compensation, and the cart's credit was capped to Y since) is given back
 * under the lock, then Y is taken: the order carries Y, so Y must be what left the balance. Not once a reversal exists:
 * that order was cancelled.
 */
export async function redeemRule(
  tx: LedgerTx,
  input: { customer_id: string; points: number; cart_id: string },
): Promise<{ balance: number; repeated: boolean }> {
  wholePositive(input.points)
  await tx.lock(input.customer_id)
  const key = redeemReference(input.cart_id)
  const earlier = await tx.byReference(key)
  if (earlier) {
    if (earlier.customer_id !== input.customer_id)
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Erre a kosárra más vevő pontjai már be lettek váltva.")
    if (-earlier.points === input.points) return { balance: sumPoints(await tx.rows(input.customer_id)), repeated: true }
    if (await tx.byReference(reverseReference(input.cart_id)))
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Erre a kosárra már volt visszavont beváltás, más pontszámmal nem váltható be újra.",
      )
    await tx.remove(earlier.id)
  }
  const balance = sumPoints(await tx.rows(input.customer_id))
  if (balance < input.points)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, loyaltyRefused(LOYALTY_NO_BALANCE_MESSAGE))
  await tx.create({
    customer_id: input.customer_id,
    kind: "redemption",
    points: -input.points,
    reference: key,
    reason: `Beváltás a kosárban (${input.cart_id})`,
    actor: "system",
  })
  return { balance: balance - input.points, repeated: false }
}

/**
 * UNDOES A REDEMPTION whose cart completion was rolled back: the row is soft-deleted, so the points count again and a
 * retry of the same cart can redeem again (a negative-then-positive pair would leave the key taken). Nothing to undo is a
 * no-op; a redemption an order was cancelled against is not undone (that order exists).
 */
export async function voidRule(
  tx: LedgerTx,
  input: { customer_id: string; cart_id: string },
): Promise<{ balance: number | null; voided: boolean }> {
  await tx.lock(input.customer_id)
  const earlier = await tx.byReference(redeemReference(input.cart_id))
  if (!earlier || earlier.customer_id !== input.customer_id) return { balance: null, voided: false }
  if (await tx.byReference(reverseReference(input.cart_id)))
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Ez a beváltás már visszavonva (a rendelés le lett mondva).")
  await tx.remove(earlier.id)
  return { balance: sumPoints(await tx.rows(input.customer_id)), voided: true }
}

/**
 * A CANCELLED ORDER GIVES ITS POINTS BACK: one positive row, what is still out of the cart's redemption (all of it, less what went
 * back as a surplus, `surplusRule`), once (the key is the cart, so a repeated event stores nothing). `order_id` names the order in the
 * history. A cart that was never redeemed has nothing to give back; when all of it went back already, no row is written.
 */
export async function reverseRule(
  tx: LedgerTx,
  input: { customer_id: string; cart_id: string; order_id: string },
): Promise<{ balance: number; points: number; repeated: boolean }> {
  await tx.lock(input.customer_id)
  const redeemed = await tx.byReference(redeemReference(input.cart_id))
  if (!redeemed || redeemed.customer_id !== input.customer_id)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Erről a kosárról ennek a vevőnek nem volt beváltás, nincs mit visszaadni.",
    )
  const key = reverseReference(input.cart_id)
  const done = await tx.byReference(key)
  if (done) return { balance: sumPoints(await tx.rows(input.customer_id)), points: done.points, repeated: true }
  const rows = await tx.rows(input.customer_id)
  const points = -redeemed.points - surplusOf(rows, input.cart_id)
  if (points <= 0) return { balance: sumPoints(rows), points: 0, repeated: true }
  await tx.create({
    customer_id: input.customer_id,
    kind: "reversal",
    points,
    order_id: input.order_id,
    reference: key,
    reason: `A rendelés (${input.order_id}) le lett mondva: a beváltott pontok visszajárnak`,
    actor: "system",
  })
  return { balance: sumPoints(await tx.rows(input.customer_id)), points, repeated: false }
}

/**
 * AN ORDER THAT GOT CHEAPER THAN ITS POINTS GIVES THE SURPLUS BACK (card b5677bad), once per order version that recorded it. Never
 * more than what is still out of the redemption, and nothing once the order was cancelled (that gave the rest back).
 */
export async function surplusRule(
  tx: LedgerTx,
  input: { customer_id: string; cart_id: string; order_id: string; points: number; version: number },
): Promise<{ balance: number; points: number; repeated: boolean }> {
  wholePositive(input.points)
  await tx.lock(input.customer_id)
  const redeemed = await tx.byReference(redeemReference(input.cart_id))
  if (!redeemed || redeemed.customer_id !== input.customer_id)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Erről a kosárról ennek a vevőnek nem volt beváltás, nincs mit visszaadni.",
    )
  const key = surplusReference(input.cart_id, input.version)
  const earlier = await tx.byReference(key)
  const rows = await tx.rows(input.customer_id)
  if (earlier) return { balance: sumPoints(rows), points: earlier.points, repeated: true }
  const out = (await tx.byReference(reverseReference(input.cart_id))) ? 0 : -redeemed.points - surplusOf(rows, input.cart_id)
  if (input.points > out)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `A visszaírás több pont lenne, mint ami a beváltásból még visszajár (${out}).`,
    )
  await tx.create({
    customer_id: input.customer_id,
    kind: "reversal",
    points: input.points,
    order_id: input.order_id,
    reference: key,
    reason: `A rendelés (${input.order_id}) kevesebbe kerül, mint a beváltott pontok: a többlet visszajár`,
    actor: "system",
  })
  return { balance: sumPoints(rows) + input.points, points: input.points, repeated: false }
}

/**
 * THE POINTS AN ORDER EARNED, credited ONCE when the order is closed (card dfb79916). The key is the order (`accrue:<order>`),
 * so a repeated event, a second "closed" move or a retry stores nothing twice. A customer other than the one the first credit
 * named is refused: an order has one customer, and a mismatch is a data fault to see, not to overwrite.
 */
export async function accrueRule(
  tx: LedgerTx,
  input: { customer_id: string; order_id: string; points: number },
): Promise<{ balance: number; points: number; repeated: boolean }> {
  wholePositive(input.points)
  await tx.lock(input.customer_id)
  const key = accrueReference(input.order_id)
  const earlier = await tx.byReference(key)
  if (earlier) {
    if (earlier.customer_id !== input.customer_id)
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Erre a rendelésre más vevőnek már jóvá lettek írva a pontok.")
    return { balance: sumPoints(await tx.rows(input.customer_id)), points: earlier.points, repeated: true }
  }
  await tx.create({
    customer_id: input.customer_id,
    kind: "accrual",
    points: input.points,
    order_id: input.order_id,
    reference: key,
    reason: `Pontgyűjtés a lezárt rendelés után (${input.order_id})`,
    actor: "system",
  })
  return { balance: sumPoints(await tx.rows(input.customer_id)), points: input.points, repeated: false }
}

/**
 * A ONE-TIME BONUS (registration, newsletter confirmation; card dfb79916): one positive row per customer and kind, keyed
 * `bonus:<kind>:<customer>`, so a repeated event, a retry or a second confirmation stores nothing twice. The customer's lock
 * serializes it with the other movements. `order_id` stays empty: the bonus belongs to the customer, not to an order.
 */
export async function bonusRule(
  tx: LedgerTx,
  input: { customer_id: string; kind: BonusKind; points: number },
): Promise<{ balance: number; points: number; repeated: boolean }> {
  wholePositive(input.points)
  await tx.lock(input.customer_id)
  const key = bonusReference(input.kind, input.customer_id)
  const earlier = await tx.byReference(key)
  if (earlier) return { balance: sumPoints(await tx.rows(input.customer_id)), points: earlier.points, repeated: true }
  await tx.create({
    customer_id: input.customer_id,
    kind: "accrual",
    points: input.points,
    reference: key,
    reason: input.kind === "signup" ? "Regisztrációs pont" : "Pont a hírlevél-feliratkozás megerősítéséért",
    actor: "system",
  })
  return { balance: sumPoints(await tx.rows(input.customer_id)), points: input.points, repeated: false }
}

/**
 * A GUEST'S POINTS GO TO THE ACCOUNT THAT REGISTERED WITH ITS ADDRESS (card e295215d, acrobot 64905). The OS creates a guest
 * customer (`has_account` false) for a store customer's loyalty card, and Medusa makes a NEW customer at registration, so the
 * store points would stay on a record nobody can reach. Two rows in one transaction: the guest's whole balance out and the
 * same in. Both customers are locked, in id order, so two transfers cannot deadlock.
 *
 * REPEATABLE (acrobot 65098, the gap murena named in #3157): points that land on the guest AFTER a transfer go over with the
 * next call. The keys carry the guest's newest row (`transferOutReference`), so a second call with nothing new moves nothing
 * (the guest's balance is zero), and two identical calls racing store one sweep (the unique index on the key). A guest whose
 * earlier transfers went to ANOTHER customer is refused: a data fault to see, not to overwrite. A negative balance is a fault
 * too. `repeated` says that nothing was left and the guest had been moved here before.
 */
export async function transferRule(
  tx: LedgerTx,
  input: { from_customer_id: string; to_customer_id: string },
): Promise<{ points: number; repeated: boolean }> {
  const { from_customer_id: from, to_customer_id: to } = input
  if (from === to) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Egy vevő pontjai önmagára nem vezethetők át.")
  for (const id of [from, to].sort()) await tx.lock(id)
  const rows = await tx.rows(from)
  // exactly this guest's keys: `transfer:<guest>` (the first shape) or `transfer:<guest>:<row>`, never a longer id that starts alike
  const earlierOut = rows.filter(
    (row) => (row.reference === `transfer:${from}` || row.reference?.startsWith(`transfer:${from}:`)) && row.points < 0,
  )
  for (const out of earlierOut) {
    const into = await tx.byReference(transferInFor(out.reference as string))
    if (into?.customer_id !== to)
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Ennek a vendég-vevőnek a pontjai már egy másik vevőhöz kerültek.")
  }
  const balance = sumPoints(rows)
  if (balance < 0)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `A vendég-vevő egyenlege negatív (${balance}), nem vezethető át.`)
  if (balance === 0) return { points: 0, repeated: earlierOut.length > 0 }
  const newest = [...rows].sort((a, b) => {
    const at = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    return at !== 0 ? at : a.id.localeCompare(b.id)
  })[rows.length - 1] as LoyaltyEntryRow
  await tx.create({
    customer_id: from,
    kind: "adjustment",
    points: -balance,
    reference: transferOutReference(from, newest.id),
    reason: `Átvezetés a regisztrált vevőre (${to})`,
    actor: "system",
  })
  await tx.create({
    customer_id: to,
    kind: "adjustment",
    points: balance,
    reference: transferInReference(from, newest.id),
    reason: `Átvezetés a vendég-vevőről (${from})`,
    actor: "system",
  })
  return { points: balance, repeated: false }
}
