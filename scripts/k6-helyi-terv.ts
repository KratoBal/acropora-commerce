/**
 * THE HOLDER'S SIDE OF THE K6 DRY RUN (cutover plan V3; acrobot 76577, 76579). Runs on the machine that holds the UNAS export and the
 * private key; nothing goes anywhere. The same pure functions as the container's `plan` mode, with the shop's customers taken from
 * the sealed list of `export-existing-customer-keys` instead of the shop itself. Prints the same `MEASURE-RESULT` lines.
 *
 *   cd apps/backend && npx tsx ../../scripts/k6-helyi-terv.ts <rows.json> <sealed-line-file> <private-key.pem>
 */
import { readFileSync } from "node:fs"

import { fromHashed, unseal, type HashedExisting } from "../apps/backend/src/workflows/utils/customer-import/hashed-existing"
import { maskEmail, parseCustomerRows, planCustomerImport } from "../apps/backend/src/workflows/utils/customer-import/unas-customers"

const [rowsFile, sealedFile, keyFile] = process.argv.slice(2)
if (!rowsFile || !sealedFile || !keyFile) {
  console.error("usage: npx tsx ../../scripts/k6-helyi-terv.ts <rows.json> <sealed-line-file> <private-key.pem>")
  process.exit(2)
}
const sealedText = readFileSync(sealedFile, "utf8")
// the file may hold the whole task output: the sealed line is the one after SEALED-RESULT
const sealed = (sealedText.match(/SEALED-RESULT\s+(\S+)/)?.[1] ?? sealedText).trim()
const hashed = unseal(sealed, readFileSync(keyFile, "utf8")) as HashedExisting
// the shop's side, counted here: the sealed file carries no clear count (barracuda 76609)
console.log(`MEASURE-RESULT customers ${JSON.stringify({ addresses: Object.keys(hashed).length, customers: Object.values(hashed).flat().length })}`)
const { rows, problems } = parseCustomerRows(JSON.parse(readFileSync(rowsFile, "utf8")))
const plan = planCustomerImport(rows, fromHashed(hashed, rows), problems)
const out = (section: string, value: unknown) => console.log(`MEASURE-RESULT ${section} ${JSON.stringify(value)}`)
out("plan", { rows: rows.length, ...plan.counts })
out(
  "conflicts",
  plan.items.filter((i) => i.kind === "conflict_unverified_account").map((i) => ({ unas_id: i.row.unas_id, email: maskEmail(i.row.email) }))
)
out("problems", plan.problems)
