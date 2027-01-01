import type { Logger } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  Modules,
  QueryContext,
} from "@medusajs/framework/utils"
import { errorText } from "./error-text"

/**
 * THE OMNIBUS REFERENCE OF A CART LINE, KEPT ON THE LINE (card 90c54873, acrobot 62358, 2026-11-26).
 *
 * An order confirmation and the order history are documents: they may not change because a price reduction starts or ends
 * later. The storefront decides "is this line a reduction" from the variant's metadata key `omnibus_lowest_price_30d` (the OS
 * writes it while a reduction runs and clears it when it ends), and for a placed order that is the LIVE variant, not the one the
 * customer bought under. So the key's text is copied onto the cart LINE (`items.metadata`), in every cart refresh, right after the
 * line's price is recalculated: price and reference are then written in the same step, and `completeCartWorkflow` (and the split
 * completion, which copies line metadata) carries the line metadata onto the order line. The order pages read the line's copy;
 * a line without it (every order placed before this) is shown without a strike.
 *
 * ONLY THE ONE KEY IS SENT, the rest of the line's metadata is not in the update (the module merges key by key). A variant without
 * the key (no reduction, or it has ended) sends the key as an empty text, which is how the merge deletes it. A line that is already
 * right is not written, so a refresh that changes nothing writes nothing.
 *
 * THE COPY IS MADE ONLY WHILE THE VARIANT'S PRICE COMES FROM A SALE PRICE LIST (barracuda 77278, acrobot 77279). The product page asks for
 * that condition (`arCsokkentesOf`: `price_list_type === "sale"`), and the OS clears the key only in its next round while the price list
 * expires at once: after a sale that ended (a permanently lowered price) the key can stand with no sale behind it, and a line that
 * copied it would be struck through where the product page is silent. So a variant whose current price is not a sale price gets no copy
 * (and an existing copy is removed), and the cart and the order read the line's copy, one source for both.
 * The sale is asked in the cart's own region and currency; a sale price list restricted to a customer group is not seen from here, and
 * the safe side is the quiet one: no strike-through.
 *
 * WHAT IT DOES NOT DO: it does not decide whether the line is a reduction (that stays the storefront's pure function over the
 * line's `unit_price` and this text), and it does not re-read at completion: the order carries what the last refresh wrote,
 * the same moment as the line's `unit_price`.
 */
export const OMNIBUS_LINE_KEY = "omnibus_lowest_price_30d"

type Metadata = Record<string, unknown> | null | undefined

export type OmnibusSnapshotLine = {
  id?: string | null
  metadata?: Metadata
  variant_id?: string | null
  variant?: { metadata?: Metadata } | null
}

export type OmnibusSnapshotUpdate = {
  id: string
  metadata: Record<string, unknown>
}

const textOf = (metadata: Metadata): string | null => {
  const value = metadata?.[OMNIBUS_LINE_KEY]
  return typeof value === "string" && value !== "" ? value : null
}

/**
 * The line updates that make every line's copy equal its variant's key WHILE THE VARIANT IS ON SALE (and nothing else): a variant whose
 * id is not in `saleVariantIds` wants no copy, whatever its key says. Pure.
 */
export const planOmnibusSnapshots = (
  lines: readonly OmnibusSnapshotLine[] | null | undefined,
  saleVariantIds: ReadonlySet<string>
): OmnibusSnapshotUpdate[] => {
  const updates: OmnibusSnapshotUpdate[] = []

  for (const line of lines ?? []) {
    if (!line.id) {
      continue
    }

    const onSale = !!line.variant_id && saleVariantIds.has(line.variant_id)
    const wanted = onSale ? textOf(line.variant?.metadata) : null
    const current = textOf(line.metadata)

    if (wanted === current) {
      continue
    }

    // ONLY OUR KEY GOES IN THE UPDATE (barracuda, #913 CHANGES): the cart module's `updateLineItems` MERGES metadata key by key
    // (`mergeMetadata`, @medusajs/utils: a key that is absent from the update stays, only an empty text "" deletes it), so a copy
    // of the rest would overwrite a key someone wrote meanwhile, and leaving our key out would not remove it
    updates.push({
      id: line.id,
      metadata: { [OMNIBUS_LINE_KEY]: wanted ?? "" },
    })
  }

  return updates
}

/** The variant id of a variant whose current price in the cart's region and currency comes from a sale price list. */
type PricedVariant = {
  id?: string | null
  calculated_price?: {
    calculated_price?: { price_list_type?: string | null } | null
  } | null
}

export const saleVariantIdsOf = (
  variants: readonly PricedVariant[] | null | undefined
): Set<string> => {
  const ids = new Set<string>()

  for (const variant of variants ?? []) {
    if (
      variant.id &&
      variant.calculated_price?.calculated_price?.price_list_type === "sale"
    ) {
      ids.add(variant.id)
    }
  }

  return ids
}

type Container = { resolve: <T = unknown>(key: string) => T }

type CartLines = {
  updateLineItems(
    data: { id: string; metadata: Record<string, unknown> }[]
  ): Promise<unknown>
}

/**
 * Reads the cart's lines with their variants' metadata and writes the planned copies. NEVER THROWS, for the reason of the other
 * refresh-hook steps: every cart operation passes here, and an error would fail adding an item. A line it could not write keeps
 * its old copy; the logged line names the cart.
 */
export const snapshotOmnibusReferences = async (
  cartId: string,
  container: Container,
  logger: Pick<Logger, "error">
): Promise<void> => {
  try {
    const query = container.resolve<{
      graph: (input: {
        entity: string
        filters: Record<string, unknown>
        fields: string[]
        context?: Record<string, unknown>
      }) => Promise<{ data?: unknown[] }>
    }>(ContainerRegistrationKeys.QUERY)

    const { data } = await query.graph({
      entity: "cart",
      filters: { id: cartId },
      fields: [
        "id",
        "region_id",
        "currency_code",
        "items.id",
        "items.variant_id",
        "items.metadata",
        "items.variant.metadata",
      ],
    })

    const cart = data?.[0] as
      | {
          region_id?: string | null
          currency_code?: string | null
          items?: OmnibusSnapshotLine[]
        }
      | undefined

    // the price is asked only for the variants that carry the key: a cart without a reduction costs no second read
    const keyed = [
      ...new Set(
        (cart?.items ?? [])
          .filter((line) => line.variant_id && textOf(line.variant?.metadata))
          .map((line) => line.variant_id as string)
      ),
    ]
    let saleVariantIds = new Set<string>()

    if (keyed.length > 0) {
      const priced = await query.graph({
        entity: "variant",
        filters: { id: keyed },
        fields: ["id", "calculated_price.*"],
        context: {
          calculated_price: QueryContext({
            region_id: cart?.region_id,
            currency_code: cart?.currency_code,
          }),
        },
      })

      saleVariantIds = saleVariantIdsOf(priced.data as PricedVariant[])
    }

    const updates = planOmnibusSnapshots(cart?.items, saleVariantIds)

    if (updates.length === 0) {
      return
    }

    await container.resolve<CartLines>(Modules.CART).updateLineItems(updates)
  } catch (error) {
    logger.error(
      `Cart ${cartId}: could not keep the Omnibus reference on its lines. ${
        errorText(error)
      }`
    )
  }
}

type CartLineStore = CartLines & {
  listLineItems(
    filters: { cart_id: string; variant_id: string[] },
    config: { select: string[] }
  ): Promise<{ id: string; metadata?: Metadata }[]>
}

/**
 * ONE PRODUCT, ONE LINE, ALSO DURING A SALE (card 1451a856). Medusa merges an added item into a line only when their metadata
 * match, and a new item never carries the reference, so during a sale every add opened a new line (and the stock was checked for
 * that line alone). Before an add the reference comes off the lines of the added variants; the refresh at the end of the same add
 * writes it again, with the price, on the merged line. Called from the add-to-cart hook: inside the cart's lock, before Medusa
 * looks for the line to merge into. Returns what it took off, so a failed add puts it back. NEVER THROWS: a failure here leaves
 * the old behaviour (a second line), and must not stop the buyer from adding the item.
 */
export const releaseOmnibusReferences = async (
  cartId: string,
  variantIds: string[],
  container: Container,
  logger: Pick<Logger, "error">
): Promise<OmnibusSnapshotUpdate[]> => {
  if (variantIds.length === 0) {
    return []
  }

  try {
    const cart = container.resolve<CartLineStore>(Modules.CART)
    const lines = await cart.listLineItems(
      { cart_id: cartId, variant_id: variantIds },
      { select: ["id", "metadata"] }
    )
    const held = lines.filter((line) => textOf(line.metadata))

    if (held.length === 0) {
      return []
    }

    await cart.updateLineItems(
      held.map((line) => ({ id: line.id, metadata: { [OMNIBUS_LINE_KEY]: "" } }))
    )

    return held.map((line) => ({
      id: line.id,
      metadata: { [OMNIBUS_LINE_KEY]: textOf(line.metadata) as string },
    }))
  } catch (error) {
    logger.error(
      `Cart ${cartId}: could not release the Omnibus reference before an add. ${
        errorText(error)
      }`
    )
    return []
  }
}

export const restoreOmnibusReferences = async (
  released: OmnibusSnapshotUpdate[] | undefined,
  container: Container
): Promise<void> => {
  if (!released?.length) {
    return
  }

  await container.resolve<CartLines>(Modules.CART).updateLineItems(released)
}
