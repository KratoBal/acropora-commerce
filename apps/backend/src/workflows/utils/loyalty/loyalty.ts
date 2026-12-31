import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../../modules/loyalty"
import type LoyaltyModuleService from "../../../modules/loyalty/service"
import type { LoyaltyEntryRow, NewLoyaltyEntry } from "../../../modules/loyalty/service"
import { MERGED_INTO_METADATA_KEY } from "./transfer-guest-points"
import { errorText } from "../error-text"

/**
 * THE LOYALTY LEDGER'S READ AND MANUAL ADJUSTMENT (card dfb79916, first PR: no cart, no accrual yet). The rules sit here
 * against injected operations, so they are measured without a database or a running Medusa; `loyaltyOperations` is the
 * one place that binds them to the module and the customer module.
 */
export type LoyaltyOperations = {
  customerExists(customerId: string): Promise<boolean>
  balanceOf(customerId: string): Promise<number>
  /** The newest rows first, at most `limit`. */
  recent(customerId: string, limit: number): Promise<LoyaltyEntryRow[]>
  findByReference(reference: string): Promise<LoyaltyEntryRow | null>
  addEntryChecked(
    input: NewLoyaltyEntry,
  ): Promise<{ status: "ok"; entry: LoyaltyEntryRow } | { status: "overdraw"; balance: number }>
  /** The registered customer a GUEST was merged into (`merged_into`), or null; a customer with an account answers null. */
  mergedInto(customerId: string): Promise<string | null>
  /** Sweeps what is left on a merged guest over (`transferPoints`); a failure is logged, never thrown. */
  sweep(fromCustomerId: string, toCustomerId: string): Promise<void>
}

/** How far a chain of merges is followed: a guest merged into a customer that was merged too is rare, a loop is a fault. */
export const MERGE_HOPS = 3

/**
 * THE CUSTOMER A MOVEMENT OR A READ REALLY BELONGS TO (card e295215d, acrobot 65098). A guest the OS made for a loyalty card is
 * merged into the account that registered with its address (`merged_into`); from then on a credit sent to the guest's id goes to
 * that account, and what was left on the guest is swept over first. So a store sale between the merge and the OS relinking the
 * card does not leave points on a record nobody can reach. `chain` is every id on the way, the asked one first: a row stored
 * under any of them is the same customer's (a retry of a credit made before the merge is still a replay).
 */
export const followMerge = async (
  ops: Pick<LoyaltyOperations, "mergedInto" | "sweep">,
  customerId: string,
): Promise<{ target: string; chain: string[] }> => {
  const chain = [customerId]
  for (let hop = 0; hop < MERGE_HOPS; hop++) {
    const current = chain[chain.length - 1] as string
    const next = await ops.mergedInto(current)
    if (!next || chain.includes(next)) break
    await ops.sweep(current, next)
    chain.push(next)
  }
  return { target: chain[chain.length - 1] as string, chain }
}

export type AdjustmentInput = {
  customer_id: string
  /** whole points, signed and never zero: the validator holds this, the module's check backs it */
  points: number
  reason: string
  /** the caller's key for this movement: the same key sent twice stores one row */
  reference?: string
}

export type AdjustmentResult =
  | { status: "created"; entry: LoyaltyEntryRow; balance: number }
  | { status: "replayed"; entry: LoyaltyEntryRow; balance: number }
  | { status: "customer_not_found" }
  | { status: "overdraw"; balance: number }
  | { status: "reference_conflict" }

/** A stored row as the OS reads it: everything the ledger keeps. */
export type AdminEntryView = {
  id: string
  kind: string
  points: number
  order_id: string | null
  reference: string | null
  reason: string
  actor: string
  created_at: string
}

/** A stored row as the CUSTOMER reads it: no reason and no actor (a manual credit's reason is an internal note). */
export type StoreEntryView = { id: string; kind: string; points: number; order_id: string | null; created_at: string }

const iso = (value: Date | string): string => (value instanceof Date ? value.toISOString() : new Date(value).toISOString())

export const adminEntryView = (row: LoyaltyEntryRow): AdminEntryView => ({
  id: row.id,
  kind: row.kind,
  points: row.points,
  order_id: row.order_id,
  reference: row.reference,
  reason: row.reason,
  actor: row.actor,
  created_at: iso(row.created_at),
})

export const storeEntryView = (row: LoyaltyEntryRow): StoreEntryView => ({
  id: row.id,
  kind: row.kind,
  points: row.points,
  order_id: row.order_id,
  created_at: iso(row.created_at),
})

/**
 * The same movement: the same customer (any id of its merge chain), the same points. Anything else under a used key is a
 * conflict, not a replay.
 */
const sameMovement = (row: LoyaltyEntryRow, input: AdjustmentInput, owners: readonly string[]): boolean =>
  owners.includes(row.customer_id) && row.points === input.points && row.kind === "adjustment"

/**
 * ONE MANUAL CREDIT OR DEBIT. Order of the checks matters: the customer must exist (a typo in an id must not open a
 * ledger for nobody); a key already used answers the stored row (a replay) or a conflict; only then is a debit measured
 * against the balance, in the module's one transaction. A lost race on the key (two identical requests at once: the
 * unique index refuses the second) is read again and answered as the replay it is.
 *
 * SO IS A DEBIT THAT THE BALANCE NO LONGER COVERS (card af32774a): two identical debits at once, the second looked for the
 * key before the first was stored and got the customer's lock after it, so it measured a balance the first had already
 * taken from. `overdraw` tells the OS that nothing was taken: it closes the redemption, and nobody gives the points back.
 */
export const adjustLoyalty = async (
  ops: LoyaltyOperations,
  input: AdjustmentInput,
  actor: string,
): Promise<AdjustmentResult> => {
  if (!(await ops.customerExists(input.customer_id))) return { status: "customer_not_found" }
  const { target, chain } = await followMerge(ops, input.customer_id)

  /** The answer the used key gives, or null when the key is not used (or there is none). */
  const storedAnswer = async (): Promise<AdjustmentResult | null> => {
    const used = input.reference ? await ops.findByReference(input.reference) : null
    if (!used) return null
    if (!sameMovement(used, input, chain)) return { status: "reference_conflict" }
    return { status: "replayed", entry: used, balance: await ops.balanceOf(target) }
  }

  const known = await storedAnswer()
  if (known) return known

  let outcome: Awaited<ReturnType<LoyaltyOperations["addEntryChecked"]>>
  try {
    outcome = await ops.addEntryChecked({
      customer_id: target,
      kind: "adjustment",
      points: input.points,
      reference: input.reference ?? null,
      reason: input.reason,
      actor,
    })
  } catch (error) {
    // the unique index on the key refused a row a racing request stored first: answer that one, or rethrow
    const winner = await storedAnswer()
    if (winner) return winner
    throw error
  }

  // the first of the two is stored by now: its transaction had to end before this one got the lock
  if (outcome.status === "overdraw") return (await storedAnswer()) ?? { status: "overdraw", balance: outcome.balance }
  return { status: "created", entry: outcome.entry, balance: await ops.balanceOf(target) }
}

export type LoyaltyReadResult =
  | { status: "ok"; balance: number; entries: LoyaltyEntryRow[]; mergedInto: string | null }
  | { status: "customer_not_found" }

/**
 * The balance and the newest rows. The admin read asks first whether the customer exists, and follows a merged guest to the
 * account it was merged into (`followMerge`: the POS reads the guest's id until the OS relinks the card); `mergedInto` names that
 * account. The store read has the session's id, a customer with an account, so it follows nothing.
 */
export const readLoyalty = async (
  ops: LoyaltyOperations,
  customerId: string,
  options: { limit: number; checkCustomer: boolean },
): Promise<LoyaltyReadResult> => {
  if (options.checkCustomer && !(await ops.customerExists(customerId))) return { status: "customer_not_found" }
  const owner = options.checkCustomer ? (await followMerge(ops, customerId)).target : customerId
  const [balance, entries] = await Promise.all([ops.balanceOf(owner), ops.recent(owner, options.limit)])
  return { status: "ok", balance, entries, mergedInto: owner === customerId ? null : owner }
}

/** The newest first; the id breaks a tie, so two rows stored in the same instant always come in the same order. */
export const RECENT_ORDER = { created_at: "DESC", id: "DESC" } as const

/** The binding to the module and the customer module: the only code here that touches the container. */
export const loyaltyOperations = (scope: MedusaContainer): LoyaltyOperations => {
  const loyalty = (): LoyaltyModuleService => scope.resolve(LOYALTY_MODULE)
  return {
    async customerExists(customerId) {
      const customerModule = scope.resolve(Modules.CUSTOMER) as {
        listCustomers(filters: { id: string }, config: { take: number; select: string[] }): Promise<{ id: string }[]>
      }
      return (await customerModule.listCustomers({ id: customerId }, { take: 1, select: ["id"] })).length > 0
    },
    balanceOf: (customerId) => loyalty().balanceOf(customerId),
    async recent(customerId, limit) {
      return (await loyalty().listLoyaltyEntries(
        { customer_id: customerId },
        { take: limit, order: { ...RECENT_ORDER } },
      )) as LoyaltyEntryRow[]
    },
    async findByReference(reference) {
      const [row] = (await loyalty().listLoyaltyEntries({ reference }, { take: 1 })) as LoyaltyEntryRow[]
      return row ?? null
    },
    addEntryChecked: (input) => loyalty().addEntryChecked(input),
    async mergedInto(customerId) {
      const customerModule = scope.resolve(Modules.CUSTOMER) as {
        listCustomers(
          filters: { id: string },
          config: { take: number; select: string[] },
        ): Promise<{ id: string; has_account?: boolean | null; metadata?: Record<string, unknown> | null }[]>
      }
      const [customer] = await customerModule.listCustomers(
        { id: customerId },
        { take: 1, select: ["id", "has_account", "metadata"] },
      )
      // ONLY A GUEST: a customer with an account can edit its own metadata in the store, so its `merged_into` decides nothing
      if (!customer || customer.has_account === true) return null
      const into = customer.metadata?.[MERGED_INTO_METADATA_KEY]
      return typeof into === "string" && into.trim() ? into : null
    },
    async sweep(fromCustomerId, toCustomerId) {
      try {
        await loyalty().transferPoints({ from_customer_id: fromCustomerId, to_customer_id: toCustomerId })
      } catch (error) {
        const logger = scope.resolve(ContainerRegistrationKeys.LOGGER) as { error: (message: string) => void }
        logger.error(
          `Loyalty sweep from merged guest ${fromCustomerId} to ${toCustomerId} failed: ${errorText(error)}. Move the rest by hand.`,
        )
      }
    },
  }
}
