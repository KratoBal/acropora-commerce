import { readFileSync } from "node:fs"

import { ExecArgs } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { existingCustomersLookup } from "../workflows/utils/customer-import/existing-customers"
import {
  applyCustomerImport,
  applyRefusal,
  decodeImportInput,
  maskEmail,
  parseCustomerRows,
  planCustomerImport,
  spellingsOf,
} from "../workflows/utils/customer-import/unas-customers"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"

/**
 * THE UNAS CUSTOMERS INTO THE SHOP, ONCE (V1 K6, task commerce-vevo-migracio). The rules are in
 * `workflows/utils/customer-import/unas-customers.ts`; the plan is agents/nautilus/tervek/vevo-migracio-terv-2026-12-15.md v3.
 *
 *   medusa exec ./src/scripts/import-unas-customers.ts <base64 of the JSON below>
 *
 *   {"mode":"plan","file":"/path/customers.json"}      nothing is written (the default mode): the counts, conflicts and problems
 *   {"mode":"apply","file":"...","confirm_create":N,"confirm_promote_guest":M,"confirm_annotate_verified":K}
 *                                                      writes what the plan said
 *
 * The rows file comes from `scripts/unas-customers-export.py` (made by whoever holds the UNAS key; it holds names and addresses and
 * stays with them). This script talks to no other system and makes no auth identity: the password comes over lazily (3195), later.
 * Which shop it runs against is decided before it runs: NOT the test shop with real addresses (acrobot 74701). Output: `MEASURE-RESULT`
 * lines with counts; an address only masked; a name or a full address is never printed.
 */
const out = (section: string, value: unknown) => {
  console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)
}

export default async function importUnasCustomers({ container, args }: ExecArgs) {
  const input = decodeImportInput(inputArgument(args ?? []))
  let json: unknown
  try {
    json = JSON.parse(readFileSync(input.file, "utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the rows file cannot be read or is not JSON")
  }
  const { rows, problems } = parseCustomerRows(json)
  const lookup = existingCustomersLookup(container)
  const existing = await lookup(spellingsOf(rows))
  const plan = planCustomerImport(rows, existing, problems)
  out("plan", { rows: rows.length, ...plan.counts })
  out(
    "conflicts",
    plan.items.filter((i) => i.kind === "conflict_unverified_account").map((i) => ({ unas_id: i.row.unas_id, email: maskEmail(i.row.email) }))
  )
  out("problems", plan.problems)
  if (input.mode === "plan") return

  const refusal = applyRefusal(input, plan)
  if (refusal) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, refusal)
  const done = await applyCustomerImport(container.resolve(Modules.CUSTOMER) as never, lookup, plan)
  out("applied", done)
}
