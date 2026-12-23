/**
 * THE INVOICE TAKES THE PIECE, SO THE SHOP'S PROMISE FOR IT ENDS (task t-20261223-webshop-keszlet-levonas, card 24a40d20).
 *
 * The OS books a webshop sale when the invoice is issued, and its projector then writes the OS's free stock into the
 * shop's `stocked_quantity`. The order's reservation would still hold the same piece, so it would be counted twice. So
 * after the booking the OS SETTLES the invoiced lines here: the reserved piece leaves `stocked_quantity` and the
 * reservation, and the free number the shop offers does not change. A storno RESTORES it while the order is still live.
 *
 * NO FULFILLMENT is created: an order with an open fulfillment cannot be canceled or refunded by "Sikertelenül
 * lezárt" (`cancel-on-unsuccessful-close.ts`).
 *
 * THE JOURNAL sits on the order, under one metadata key, keyed by invoice id (never on the lines: a split copies a
 * line's metadata to the new order, and the order's own metadata it copies only by a named list). It is written BEFORE
 * anything moves ("planned"), and marked "done" after; a restore closes the invoice, so a settle that arrives late
 * (the OS's call timed out, the storno came meanwhile) takes nothing.
 *
 * TWO LOCKS. The order's (one settle or restore at a time), and inside it the inventory item's, with Medusa's own key:
 * the inventory module reads a number, adds the change and writes it back, and every step of Medusa's that touches
 * stock or a reservation holds that lock, so without it a checkout beside us could lose its own change (barracuda on
 * #1218). Never two item locks at once: Medusa takes several keys side by side, holding two we could stall each other.
 * Everything a write depends on is read again inside the item's lock.
 *
 * EVERY ERROR LANDS ON THE SAFE SIDE: the shop offers fewer pieces, never more. The stock is decreased before the
 * reservation is released, and on a repeat of an unfinished settle a reservation that still stands at its old number
 * is settled again (at worst the piece leaves `stocked_quantity` twice, which the projector writes back).
 */
export const STOCK_SETTLEMENTS_KEY = "acropora_stock_settlements"

export type SettlementRow = {
  item_id: string
  inventory_item_id: string
  location_id: string
  reservation_id: string
  /** The reservation's quantity before the settle. */
  before: number
  /** How many of the reserved pieces the invoice took. */
  taken: number
  /** How many of them left `stocked_quantity` (never below zero). */
  stock_taken: number
  allow_backorder: boolean
}

export type SettlementEntry = {
  state: "planned" | "done" | "closed"
  rows: SettlementRow[]
  at: string
  closed_at?: string
}

export type SettlementJournal = Record<string, SettlementEntry>

export type StockReservation = {
  id: string
  line_item_id: string
  inventory_item_id: string
  location_id: string
  quantity: number
  allow_backorder: boolean
}

/** "live": the goods are still promised; "closed": handed over; "gone": canceled or closed unsuccessfully. */
export type StockOrderState = "live" | "closed" | "gone"

export type StockOrder = {
  state: StockOrderState
  metadata: Record<string, unknown> | null
  items: { id: string; variant_id: string | null }[]
}

export type StockSettlementOperations = {
  /** One settle or restore at a time on an order. */
  withLock<T>(orderId: string, job: () => Promise<T>): Promise<T>
  /** The lock Medusa's own stock and reservation steps take (`locking.execute` on the inventory item id). */
  withItemLock<T>(inventoryItemId: string, job: () => Promise<T>): Promise<T>
  loadOrder(orderId: string): Promise<StockOrder | null>
  /** Writes the journal's own metadata key only (Medusa merges metadata, the other keys stay). */
  saveJournal(orderId: string, journal: SettlementJournal): Promise<void>
  reservations(lineItemIds: string[]): Promise<StockReservation[]>
  /** How many of each inventory item one piece of the variant takes. */
  requiredQuantities(variantId: string): Promise<{ inventory_item_id: string; required_quantity: number }[]>
  stockedQuantity(inventoryItemId: string, locationId: string): Promise<number>
  adjustStock(inventoryItemId: string, locationId: string, delta: number): Promise<void>
  setReservationQuantity(reservation: StockReservation, quantity: number, allowBackorder: boolean): Promise<void>
  deleteReservation(reservationId: string): Promise<void>
  createReservation(reservation: Omit<StockReservation, "id">): Promise<void>
}

export type SettlementInput = { invoice_id: string; lines: { item_id: string; quantity: number }[] }

export type SettleResult =
  | { status: "not_found" }
  | { status: "invalid"; message: string }
  | { status: "invoice_closed" }
  | { status: "already_settled" | "settled"; rows: SettlementRow[] }

export type RestoreResult =
  | { status: "not_found" }
  | { status: "invalid"; message: string }
  | { status: "already_closed" }
  | { status: "closed"; order_state: StockOrderState; restored: number; released: number }

export const journalOf = (metadata: Record<string, unknown> | null): SettlementJournal => {
  const value = metadata?.[STOCK_SETTLEMENTS_KEY]
  return value && typeof value === "object" && !Array.isArray(value) ? (value as SettlementJournal) : {}
}

const unknownLine = (order: StockOrder, input: SettlementInput): string | null =>
  input.lines.find((line) => !order.items.some((item) => item.id === line.item_id))?.item_id ?? null

/** What the invoiced lines take from their reservations, and how much of it from `stocked_quantity`. */
const planRows = async (order: StockOrder, input: SettlementInput, ops: StockSettlementOperations): Promise<SettlementRow[]> => {
  const reservations = await ops.reservations(input.lines.map((line) => line.item_id))
  const stockLeft = new Map<string, number>()
  const rows: SettlementRow[] = []
  for (const line of input.lines) {
    const variantId = order.items.find((item) => item.id === line.item_id)?.variant_id ?? null
    const links = variantId ? await ops.requiredQuantities(variantId) : []
    const needed = new Map<string, number>()
    for (const reservation of reservations.filter((r) => r.line_item_id === line.item_id)) {
      const perPiece = links.find((l) => l.inventory_item_id === reservation.inventory_item_id)?.required_quantity ?? 1
      const need = needed.get(reservation.inventory_item_id) ?? line.quantity * perPiece
      const taken = Math.min(reservation.quantity, need)
      if (taken <= 0) continue
      needed.set(reservation.inventory_item_id, need - taken)
      const level = `${reservation.inventory_item_id}|${reservation.location_id}`
      const left =
        stockLeft.get(level) ?? Math.max(0, await ops.stockedQuantity(reservation.inventory_item_id, reservation.location_id))
      const stockTaken = Math.min(taken, left)
      stockLeft.set(level, left - stockTaken)
      rows.push({
        item_id: line.item_id,
        inventory_item_id: reservation.inventory_item_id,
        location_id: reservation.location_id,
        reservation_id: reservation.id,
        before: reservation.quantity,
        taken,
        stock_taken: stockTaken,
        allow_backorder: reservation.allow_backorder,
      })
    }
  }
  return rows
}

const releaseReservation = async (row: SettlementRow, reservation: StockReservation, ops: StockSettlementOperations) => {
  if (row.taken >= row.before) await ops.deleteReservation(reservation.id)
  else await ops.setReservationQuantity(reservation, row.before - row.taken, reservation.allow_backorder)
}

/**
 * Stock first, then the reservation; a reservation that no longer stands at its old number was settled already. Under
 * the item's lock the stock is read again: a row that may take less than planned records it before anything moves, so
 * a restore never puts back more than left.
 */
const applyRows = async (
  rows: SettlementRow[],
  ops: StockSettlementOperations,
  record: () => Promise<void>,
  resumed: boolean
) => {
  for (const row of rows) {
    await ops.withItemLock(row.inventory_item_id, async () => {
      const reservation = (await ops.reservations([row.item_id])).find((r) => r.id === row.reservation_id)
      if (!reservation || reservation.quantity !== row.before) {
        // only a run resuming an unfinished entry can find its own release done (gone, or at the settled number); in
        // every other case someone else changed it (an order edit replaces the reservation): the row took nothing
        const released = resumed && (!reservation || reservation.quantity === row.before - row.taken)
        if (!released) {
          row.taken = 0
          row.stock_taken = 0
          await record()
        }
        return
      }
      const stocked = await ops.stockedQuantity(row.inventory_item_id, row.location_id)
      const stockTaken = Math.min(row.taken, Math.max(0, stocked))
      if (stockTaken !== row.stock_taken) {
        row.stock_taken = stockTaken
        await record()
      }
      if (row.stock_taken > 0) await ops.adjustStock(row.inventory_item_id, row.location_id, -row.stock_taken)
      await releaseReservation(row, reservation, ops)
    })
  }
}

export const settleStock = (
  orderId: string,
  input: SettlementInput,
  ops: StockSettlementOperations,
  now: () => string = () => new Date().toISOString()
): Promise<SettleResult> =>
  ops.withLock(orderId, async () => {
    const order = await ops.loadOrder(orderId)
    if (!order) return { status: "not_found" }
    const unknown = unknownLine(order, input)
    if (unknown) return { status: "invalid", message: `A rendelésnek nincs ilyen tétele: ${unknown}.` }
    const journal = journalOf(order.metadata)
    let entry = journal[input.invoice_id]
    if (entry?.state === "closed") return { status: "invoice_closed" }
    if (entry?.state === "done") return { status: "already_settled", rows: entry.rows }
    const resumed = Boolean(entry)
    if (!entry) {
      entry = { state: "planned", rows: await planRows(order, input, ops), at: now() }
      await ops.saveJournal(orderId, { ...journal, [input.invoice_id]: entry })
    }
    const planned = entry
    const record = () => ops.saveJournal(orderId, { ...journal, [input.invoice_id]: planned })
    await applyRows(planned.rows, ops, record, resumed)
    await ops.saveJournal(orderId, { ...journal, [input.invoice_id]: { ...planned, state: "done" } })
    return { status: "settled", rows: entry.rows }
  })

const standing = (reservations: StockReservation[], row: SettlementRow) =>
  reservations.filter(
    (r) => r.line_item_id === row.item_id && r.inventory_item_id === row.inventory_item_id && r.location_id === row.location_id
  )

/**
 * The promise back: the reservation first (it may go over the stock for a moment), then the pieces into
 * `stocked_quantity`. A repeat finds the reservation at its old number and leaves the row. Returns the pieces put back.
 */
const restoreRows = async (entry: SettlementEntry, ops: StockSettlementOperations): Promise<number> => {
  let restored = 0
  for (const row of entry.rows) {
    await ops.withItemLock(row.inventory_item_id, async () => {
      const held = standing(await ops.reservations([row.item_id]), row)
      // an unfinished settle that had not released this reservation: whether the stock left is unknown, so none comes back
      if (entry.state === "planned" && held.some((r) => r.id === row.reservation_id && r.quantity === row.before)) return
      const quantity = Math.min(row.taken, row.before - held.reduce((sum, r) => sum + r.quantity, 0))
      if (quantity <= 0) return
      if (held[0]) await ops.setReservationQuantity(held[0], held[0].quantity + quantity, row.allow_backorder)
      else {
        await ops.createReservation({
          line_item_id: row.item_id,
          inventory_item_id: row.inventory_item_id,
          location_id: row.location_id,
          quantity,
          allow_backorder: row.allow_backorder,
        })
      }
      const stock = Math.min(row.stock_taken, quantity)
      if (stock > 0) await ops.adjustStock(row.inventory_item_id, row.location_id, stock)
      restored += quantity
    })
  }
  return restored
}

/** A handed-over order whose invoice never settled: the reservation left behind is released, the stock is not touched. */
const releaseHandedOver = async (order: StockOrder, input: SettlementInput, ops: StockSettlementOperations): Promise<number> => {
  let released = 0
  for (const row of await planRows(order, input, ops)) {
    await ops.withItemLock(row.inventory_item_id, async () => {
      const reservation = (await ops.reservations([row.item_id])).find((r) => r.id === row.reservation_id)
      if (!reservation || reservation.quantity !== row.before) return
      await releaseReservation(row, reservation, ops)
      released += row.taken
    })
  }
  return released
}

export const restoreStock = (
  orderId: string,
  input: SettlementInput,
  ops: StockSettlementOperations,
  now: () => string = () => new Date().toISOString()
): Promise<RestoreResult> =>
  ops.withLock(orderId, async () => {
    const order = await ops.loadOrder(orderId)
    if (!order) return { status: "not_found" }
    const unknown = unknownLine(order, input)
    if (unknown) return { status: "invalid", message: `A rendelésnek nincs ilyen tétele: ${unknown}.` }
    const journal = journalOf(order.metadata)
    const entry = journal[input.invoice_id]
    if (entry?.state === "closed") return { status: "already_closed" }

    let restored = 0
    let released = 0
    if (order.state === "live" && entry) restored = await restoreRows(entry, ops)
    if (order.state === "closed" && entry?.state !== "done") released = await releaseHandedOver(order, input, ops)

    await ops.saveJournal(orderId, {
      ...journal,
      [input.invoice_id]: { rows: entry?.rows ?? [], at: entry?.at ?? now(), state: "closed", closed_at: now() },
    })

    // the order can be canceled beside us (the close does not take this lock): a canceled order keeps no reservation
    if (restored && (await ops.loadOrder(orderId))?.state === "gone") {
      for (const found of await ops.reservations(input.lines.map((line) => line.item_id))) {
        await ops.withItemLock(found.inventory_item_id, async () => {
          const standingNow = await ops.reservations([found.line_item_id])
          if (standingNow.some((r) => r.id === found.id)) await ops.deleteReservation(found.id)
        })
      }
    }
    return { status: "closed", order_state: order.state, restored, released }
  })
