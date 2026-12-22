import { MedusaError } from "@medusajs/framework/utils"

/**
 * THE UNAS CUSTOMERS INTO THE SHOP, ONCE (V1 K6, task commerce-vevo-migracio; plan agents/nautilus/tervek/vevo-migracio-terv-2026-12-15.md
 * v3, barracuda APPROVE 74714). Pure functions: the rows, the plan, the write. `import-unas-customers.ts` reads the file and the shop.
 *
 * ONE UNAS CUSTOMER, ONE SHOP CUSTOMER, keyed by the e-mail address (lowercase), its identity `metadata.unas_customer_id`:
 *   create                      no customer with the address: a new account customer (`has_account`: it had an account in the UNAS)
 *                               with its shipping and invoice address; no auth identity (the lazy password transfer makes it, 3195)
 *   promote_guest               only a guest customer (from orders): the same customer becomes the account, with the addresses
 *   annotate_verified           an account whose identity is VERIFIED (a `verified_at` verification record, the signal the Google
 *                               sign-in reads): only the UNAS id goes onto it, nothing else
 *   already_linked              the account already carries this UNAS id: nothing to do (a second run)
 *   conflict_unverified_account an account whose identity is NOT verified: NOTHING is written. The shop's password sign-up does not
 *                               check the address (#1076), so anybody can register an old customer's address now; linking it would
 *                               send that customer's points (K7, paired by the UNAS id and address) to the newcomer (barracuda 74709).
 *                               Its own counter: it needs a decision, not a fix.
 * A row that cannot be taken (two accounts or two guests for one address, another UNAS id on the account, a broken row) is a problem.
 */

export const UNAS_IMPORT_MARK = "unas-import-2026-12-15"

/**
 * WHY THIS CUSTOMER IS THE UNAS CUSTOMER (`metadata.unas_identity`, the K7 points import reads it; murena 74717): `imported` for a
 * customer this import made, or a guest it promoted (no auth identity on it yet: nobody else can sign in as it); `verified` for an
 * existing account whose identity has a `verified_at` record. An account without one is never written (conflict), so it never
 * carries the UNAS id.
 */
export const UNAS_IDENTITY = { imported: "imported", verified: "verified" } as const

/**
 * WHICH BRANCH WROTE THE CUSTOMER (`metadata.unas_import_action`; acrobot 77856, the T2 rollback): `created` and `promoted` both carry
 * `unas_identity: imported`, and only a created customer may ever be deleted by the rollback (a promoted guest is an existing shop
 * customer, maybe a store customer with points). The rollback reads this mark; a customer written before it existed has none and is
 * named, never deleted, unless a person names its id.
 */
export const UNAS_IMPORT_ACTION = { created: "created", promoted: "promoted", annotated: "annotated" } as const

export type UnasAddress = {
  name: string | null
  zip: string | null
  city: string | null
  street: string | null
  country_code: string | null
  customer_type: string | null
  tax_number: string | null
}

export type UnasCustomerRow = {
  unas_id: string
  email: string
  /** The address as the UNAS has it, when it is not lowercase: the shop may hold a guest in that spelling. */
  email_as_written: string | null
  username: string | null
  name: string | null
  phone: string | null
  registered_at: string | null
  last_login_at: string | null
  blocked: boolean
  group_id: string | null
  direct_discount: number | null
  payment_restrictions: string[]
  shipping: UnasAddress | null
  invoice: UnasAddress | null
}

export type ExistingCustomer = {
  id: string
  has_account: boolean
  metadata: Record<string, unknown> | null
  first_name: string | null
  last_name: string | null
  phone: string | null
  /** For an account: its identity has a `verified_at` verification record. */
  verified: boolean
}

export type RowProblem = { line: number; reason: string; email?: string }

export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf("@")
  return at < 1 ? "***" : `${email[0]}***${email.slice(at)}`
}

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null)

const addressOf = (v: unknown): UnasAddress | null => {
  if (!v || typeof v !== "object") return null
  const a = v as Record<string, unknown>
  const out = {
    name: str(a.name),
    zip: str(a.zip),
    city: str(a.city),
    street: str(a.street),
    country_code: str(a.country_code)?.toLowerCase() ?? null,
    customer_type: str(a.customer_type),
    tax_number: str(a.tax_number),
  }
  return out.street || out.city ? out : null
}

/** The rows file of `scripts/unas-customers-export.py`; a row it cannot take is a problem, never a guess. */
export const parseCustomerRows = (json: unknown): { rows: UnasCustomerRow[]; problems: RowProblem[] } => {
  if (!Array.isArray(json)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "the rows file must be a JSON array")
  const rows: UnasCustomerRow[] = []
  const problems: RowProblem[] = []
  const seen = new Set<string>()
  json.forEach((raw, i) => {
    const line = i + 1
    const r = (raw ?? {}) as Record<string, unknown>
    const email = (str(r.email) ?? "").toLowerCase()
    const unasId = str(r.unas_id) ?? ""
    if (!EMAIL_RX.test(email) || !/^\d+$/.test(unasId)) {
      problems.push({ line, reason: "no valid address or UNAS id" })
      return
    }
    if (seen.has(email)) {
      problems.push({ line, reason: "the address is on two rows", email: maskEmail(email) })
      return
    }
    seen.add(email)
    rows.push({
      unas_id: unasId,
      email,
      email_as_written: str(r.email_as_written),
      username: str(r.username),
      name: str(r.name),
      phone: str(r.phone),
      registered_at: str(r.registered_at),
      last_login_at: str(r.last_login_at),
      blocked: r.blocked === true,
      group_id: str(r.group_id),
      direct_discount: typeof r.direct_discount === "number" ? r.direct_discount : null,
      payment_restrictions: Array.isArray(r.payment_restrictions) ? r.payment_restrictions.filter((x): x is string => typeof x === "string") : [],
      shipping: addressOf(r.shipping),
      invoice: addressOf(r.invoice),
    })
  })
  return { rows, problems }
}

/** A Hungarian name: the first word is the family name, the rest the given name; one word is a given name. */
export const splitName = (name: string | null): { first_name: string; last_name: string } => {
  const words = (name ?? "").split(/\s+/).filter(Boolean)
  if (words.length < 2) return { first_name: words[0] ?? "", last_name: "" }
  return { last_name: words[0]!, first_name: words.slice(1).join(" ") }
}

/** The UNAS facts the shop keeps on the customer (no IP, referer, newsletter, points: plan section 2). */
export const unasMetadata = (row: UnasCustomerRow): Record<string, unknown> => ({
  unas_customer_id: row.unas_id,
  unas_username: row.username,
  unas_registered_at: row.registered_at,
  unas_last_login_at: row.last_login_at,
  ...(row.blocked ? { unas_blocked: true } : {}),
  ...(row.group_id ? { unas_group_id: row.group_id } : {}),
  ...(row.direct_discount ? { unas_direct_discount: row.direct_discount } : {}),
  ...(row.payment_restrictions.length ? { unas_payment_restrictions: row.payment_restrictions } : {}),
  unas_import: UNAS_IMPORT_MARK,
})

type AddressInput = Record<string, unknown>

const sameAddress = (a: UnasAddress, b: UnasAddress) =>
  a.name === b.name && a.zip === b.zip && a.city === b.city && a.street === b.street && a.country_code === b.country_code

/**
 * The customer's addresses: the shipping one as the default for shipping; the invoice one as the default for billing (the same
 * address for both when they are equal). A company's invoice address carries the company name (`company`) and the tax number on
 * `metadata.tax_id`, where the checkout puts it (`buyer-company.ts`).
 */
export const addressesOf = (row: UnasCustomerRow): AddressInput[] => {
  const person = splitName(row.name)
  const toInput = (a: UnasAddress, defaults: { is_default_shipping: boolean; is_default_billing: boolean }): AddressInput => {
    const company = a.customer_type === "company" ? a.name : null
    const names = company ? person : splitName(a.name ?? row.name)
    return {
      first_name: names.first_name || null,
      last_name: names.last_name || null,
      company,
      address_1: a.street,
      city: a.city,
      postal_code: a.zip,
      country_code: a.country_code,
      phone: row.phone,
      ...defaults,
      ...(company && a.tax_number ? { metadata: { tax_id: a.tax_number } } : {}),
    }
  }
  const out: AddressInput[] = []
  const { shipping, invoice } = row
  if (shipping && invoice && sameAddress(shipping, invoice) && shipping.customer_type === invoice.customer_type)
    out.push(toInput(invoice, { is_default_shipping: true, is_default_billing: true }))
  else {
    if (shipping) out.push(toInput(shipping, { is_default_shipping: true, is_default_billing: !invoice }))
    if (invoice) out.push(toInput(invoice, { is_default_shipping: !shipping, is_default_billing: true }))
  }
  return out
}

export type PlanKind = "create" | "promote_guest" | "annotate_verified" | "already_linked" | "conflict_unverified_account"
export type PlanItem = { kind: PlanKind; row: UnasCustomerRow; customer_id: string | null }
export type CustomerImportPlan = {
  items: PlanItem[]
  counts: Record<PlanKind | "problems", number>
  problems: RowProblem[]
}

/** One row against the shop's customers with its address: what the import does with it, or why it cannot. */
export const classifyRow = (
  row: UnasCustomerRow,
  existing: ExistingCustomer[]
): { kind: PlanKind; customer_id: string | null } | { problem: string } => {
  const accounts = existing.filter((c) => c.has_account)
  const guests = existing.filter((c) => !c.has_account)
  if (accounts.length > 1) return { problem: "two accounts with the address" }
  const account = accounts[0]
  if (account) {
    const linked = account.metadata?.unas_customer_id
    if (linked === row.unas_id) return { kind: "already_linked", customer_id: account.id }
    if (linked !== undefined && linked !== null && linked !== "") return { problem: "the account carries another UNAS id" }
    return { kind: account.verified ? "annotate_verified" : "conflict_unverified_account", customer_id: account.id }
  }
  if (guests.length > 1) return { problem: "two guest customers with the address" }
  if (guests[0]) return { kind: "promote_guest", customer_id: guests[0].id }
  return { kind: "create", customer_id: null }
}

export const planCustomerImport = (
  rows: UnasCustomerRow[],
  existingByEmail: Map<string, ExistingCustomer[]>,
  rowProblems: RowProblem[] = []
): CustomerImportPlan => {
  const items: PlanItem[] = []
  const problems = [...rowProblems]
  const counts: CustomerImportPlan["counts"] = {
    create: 0,
    promote_guest: 0,
    annotate_verified: 0,
    already_linked: 0,
    conflict_unverified_account: 0,
    problems: 0,
  }
  rows.forEach((row, i) => {
    const verdict = classifyRow(row, existingByEmail.get(row.email) ?? [])
    if ("problem" in verdict) {
      problems.push({ line: i + 1, reason: verdict.problem, email: maskEmail(row.email) })
      return
    }
    items.push({ ...verdict, row })
    counts[verdict.kind]++
  })
  counts.problems = problems.length
  return { items, counts, problems }
}

export type ImportInput =
  | { mode: "plan"; file: string }
  | { mode: "apply"; file: string; confirm_create: number; confirm_promote_guest: number; confirm_annotate_verified: number }

/** The script's one argument: base64 of `{"mode":"plan"|"apply","file":...}`; errors name the field, never echo the input. */
export const decodeImportInput = (raw: string | null): ImportInput => {
  if (!raw) throw new MedusaError(MedusaError.Types.INVALID_DATA, "no input: the base64 of a JSON object as the one word after the script path")
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input is not base64 of valid JSON")
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input must be a JSON object")
  const o = json as Record<string, unknown>
  const mode = o.mode ?? "plan"
  if (mode !== "plan" && mode !== "apply") throw new MedusaError(MedusaError.Types.INVALID_DATA, "mode must be plan or apply")
  if (typeof o.file !== "string" || !o.file.trim()) throw new MedusaError(MedusaError.Types.INVALID_DATA, "file must be the rows file's path")
  if (mode === "plan") return { mode, file: o.file.trim() }
  const n = (k: string) => o[k]
  if (![n("confirm_create"), n("confirm_promote_guest"), n("confirm_annotate_verified")].every(Number.isInteger))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "apply needs confirm_create, confirm_promote_guest and confirm_annotate_verified: the plan's three counts"
    )
  return {
    mode,
    file: o.file.trim(),
    confirm_create: n("confirm_create") as number,
    confirm_promote_guest: n("confirm_promote_guest") as number,
    confirm_annotate_verified: n("confirm_annotate_verified") as number,
  }
}

/** Why `apply` must not write this plan, or null: the three counts repeated, and no problem left. Conflicts are not written, and do not stop it. */
export const applyRefusal = (input: Extract<ImportInput, { mode: "apply" }>, plan: CustomerImportPlan): string | null => {
  const c = plan.counts
  if (
    input.confirm_create !== c.create ||
    input.confirm_promote_guest !== c.promote_guest ||
    input.confirm_annotate_verified !== c.annotate_verified
  )
    return `the confirmation does not repeat the plan (create ${c.create}, promote_guest ${c.promote_guest}, annotate_verified ${c.annotate_verified})`
  if (c.problems > 0) return "the plan has problems: nothing is written until they are settled"
  return null
}

export type CustomerImportService = {
  listCustomers(filters: { email: string[] }, config: Record<string, unknown>): Promise<unknown[]>
  createCustomers(data: Record<string, unknown>[]): Promise<unknown[]>
  updateCustomers(id: string, data: Record<string, unknown>): Promise<unknown>
  createCustomerAddresses(data: Record<string, unknown>[]): Promise<unknown>
}

/** The shop's customers for these addresses (every spelling asked), keyed by the stored address LOWER-CASED. */
export type ExistingLookup = (emails: string[]) => Promise<Map<string, ExistingCustomer[]>>

/** Every spelling a row's address may be stored in. */
export const spellingsOf = (rows: UnasCustomerRow[]): string[] => [
  ...new Set(rows.flatMap((r) => (r.email_as_written ? [r.email, r.email_as_written] : [r.email]))),
]

const BATCH = 50

/**
 * WRITES THE PLAN. Each batch is classified AGAIN against the shop right before it writes, with the same rules: a row whose
 * verdict changed since the plan (somebody signed up, a guest ordered, an account got verified) is not written and is counted
 * (`changed_meanwhile`). Conflicts and already linked rows are never written. A failure stops the run; running it again is safe:
 * the rows already written are then `already_linked`.
 */
export const applyCustomerImport = async (
  service: CustomerImportService,
  lookup: ExistingLookup,
  plan: CustomerImportPlan
): Promise<{ created: number; promoted: number; annotated: number; changed_meanwhile: number }> => {
  const done = { created: 0, promoted: 0, annotated: 0, changed_meanwhile: 0 }
  const writable = plan.items.filter((i) => i.kind === "create" || i.kind === "promote_guest" || i.kind === "annotate_verified")
  for (let start = 0; start < writable.length; start += BATCH) {
    const batch = writable.slice(start, start + BATCH)
    const now = await lookup(spellingsOf(batch.map((i) => i.row)))
    const toCreate: Record<string, unknown>[] = []
    for (const item of batch) {
      const existing = now.get(item.row.email) ?? []
      const verdict = classifyRow(item.row, existing)
      if ("problem" in verdict || verdict.kind !== item.kind || verdict.customer_id !== item.customer_id) {
        done.changed_meanwhile++
        continue
      }
      const names = splitName(item.row.name)
      if (item.kind === "create") {
        toCreate.push({
          email: item.row.email,
          first_name: names.first_name || null,
          last_name: names.last_name || null,
          phone: item.row.phone,
          has_account: true,
          metadata: { ...unasMetadata(item.row), unas_identity: UNAS_IDENTITY.imported, unas_import_action: UNAS_IMPORT_ACTION.created },
          addresses: addressesOf(item.row),
        })
        continue
      }
      const current = existing.find((c) => c.id === item.customer_id)!
      if (item.kind === "promote_guest") {
        await service.updateCustomers(current.id, {
          has_account: true,
          first_name: current.first_name || names.first_name || null,
          last_name: current.last_name || names.last_name || null,
          phone: current.phone || item.row.phone,
          metadata: {
            ...(current.metadata ?? {}),
            ...unasMetadata(item.row),
            unas_identity: UNAS_IDENTITY.imported,
            unas_import_action: UNAS_IMPORT_ACTION.promoted,
          },
        })
        const addresses = addressesOf(item.row).map((a) => ({ ...a, customer_id: current.id }))
        if (addresses.length) await service.createCustomerAddresses(addresses)
        done.promoted++
        continue
      }
      // annotate_verified: only the UNAS id, nothing else of the account changes
      await service.updateCustomers(current.id, {
        metadata: {
          ...(current.metadata ?? {}),
          unas_customer_id: item.row.unas_id,
          unas_username: item.row.username,
          unas_import: UNAS_IMPORT_MARK,
          unas_identity: UNAS_IDENTITY.verified,
          unas_import_action: UNAS_IMPORT_ACTION.annotated,
        },
      })
      done.annotated++
    }
    if (toCreate.length) done.created += (await service.createCustomers(toCreate)).length
  }
  return done
}
