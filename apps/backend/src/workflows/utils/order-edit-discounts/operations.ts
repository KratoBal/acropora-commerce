import type { MedusaContainer } from "@medusajs/framework/types"
import { ChangeActionType, ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { createOrderChangeActionsWorkflow } from "@medusajs/medusa/core-flows"

import { amountOf } from "../gift-card-credit"
import { discountsAfterEdit, type DiscountedLine, type NewLine, type PromotionKind } from "./recalculate"

type Query = { graph(args: { entity: string; fields: string[]; filters: Record<string, unknown> }): Promise<{ data: unknown[] }> }

// `items.detail.quantity` too: without it `items.quantity` has come back empty (measured 2026-10-06, the split's note)
const ORDER_FIELDS = ["id", "items.id", "items.quantity", "items.detail.quantity", "items.unit_price", "items.adjustments.*"]

/** The lines the order holds, their numbers plain. */
const linesOf = (items: any[] | null | undefined): DiscountedLine[] =>
  (items ?? []).filter(Boolean).map((item) => ({
    id: item.id,
    quantity: amountOf(item.detail?.quantity ?? item.quantity),
    unit_price: amountOf(item.unit_price),
    adjustments: (item.adjustments ?? []).filter(Boolean).map((adjustment: any) => ({
      amount: amountOf(adjustment.amount),
      promotion_id: adjustment.promotion_id ?? null,
      code: adjustment.code ?? null,
      description: adjustment.description ?? null,
      provider_id: adjustment.provider_id ?? null,
      is_tax_inclusive: !!adjustment.is_tax_inclusive,
    })),
  }))

/**
 * Puts the recalculated discounts on the order's open edit (`recalculate.ts`), before it is confirmed: the confirm applies them
 * with the lines, and what reads the edit's new total (the card hold's decision) already sees them. An edit that carries the
 * promotions over is Medusa's to compute and is left alone. Returns how many lines changed.
 */
export const keepDiscountsOnEdit = async (container: MedusaContainer, orderId: string): Promise<number> => {
  const query = container.resolve<Query>(ContainerRegistrationKeys.QUERY)
  const changes = (
    await query.graph({
      entity: "order_change",
      fields: ["id", "version", "status", "change_type", "carry_over_promotions", "actions.action"],
      filters: { order_id: orderId, status: ["pending", "requested"] },
    })
  ).data as {
    id: string
    version: number
    change_type?: string | null
    carry_over_promotions?: boolean | null
    actions?: ({ action?: string | null } | null)[] | null
  }[]
  const change = changes.find((c) => c.change_type === "edit")
  if (!change || change.carry_over_promotions) return 0

  const [order] = (await query.graph({ entity: "order", fields: ORDER_FIELDS, filters: { id: orderId } })).data as {
    items?: any[]
  }[]
  const lines = linesOf(order?.items)
  const promotionIds = [...new Set(lines.flatMap((line) => line.adjustments.flatMap((a) => a.promotion_id ?? [])))]
  if (!lines.some((line) => line.adjustments.length)) return 0
  // a discounted line without a quantity or a price would be recalculated to nothing, or by a division by zero
  const broken = lines.find((line) => line.adjustments.length && !(line.quantity > 0 && line.unit_price > 0))
  if (broken) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Order ${orderId}: the discounted line ${broken.id} has quantity ${broken.quantity} and unit price ${broken.unit_price}; the discount is not recalculated over it`
    )
  }

  const preview = (await (
    container.resolve(Modules.ORDER) as { previewOrderChange(id: string): Promise<{ items?: any[] }> }
  ).previewOrderChange(orderId)) as { items?: any[] }
  const after: NewLine[] = (preview.items ?? []).map((item) => ({
    id: item.id,
    quantity: amountOf(item.quantity),
    unit_price: amountOf(item.unit_price),
  }))

  // a switched off or deleted coupon still says what kind it was
  const promotions = promotionIds.length
    ? await (
        container.resolve(Modules.PROMOTION) as {
          listPromotions(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<(PromotionKind & { id: string })[]>
        }
      ).listPromotions({ id: promotionIds }, { relations: ["application_method"], withDeleted: true })
    : []
  // a confirm refused earlier leaves its answer on the edit, which may have changed since
  const rewrite = !!change.actions?.some((action) => action?.action === ChangeActionType.ITEM_ADJUSTMENTS_REPLACE)
  const changed = discountsAfterEdit(lines, after, new Map(promotions.map((promotion) => [promotion.id, promotion])), rewrite)
  if (!changed.length) return 0

  await createOrderChangeActionsWorkflow(container).run({
    input: changed.map((line) => ({
      order_change_id: change.id,
      order_id: orderId,
      version: change.version,
      action: ChangeActionType.ITEM_ADJUSTMENTS_REPLACE,
      details: { reference_id: line.id, adjustments: line.adjustments },
    })),
  })
  return changed.length
}
