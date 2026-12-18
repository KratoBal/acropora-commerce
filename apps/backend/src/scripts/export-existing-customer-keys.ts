import { writeFileSync } from "node:fs"

import { ExecArgs } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { existingCustomersLookup } from "../workflows/utils/customer-import/existing-customers"
import { seal, toHashed } from "../workflows/utils/customer-import/hashed-existing"
import { K6_EXPORT_PUBLIC_KEY } from "../workflows/utils/customer-import/k6-export-public-key"

/**
 * THE SHOP'S SIDE OF THE K6 DRY RUN, READ ONLY (cutover plan V3; acrobot 76577, 76579; `hashed-existing.ts`).
 *
 *   medusa exec ./src/scripts/export-existing-customer-keys.js <output file>      (in the built image the scripts are .js)
 *
 * Lists every customer of this shop by `sha256(lowercase address)` with the four fields the import plan reads (id, has_account,
 * verified, unas_customer_id), SEALED with the holder's public key, into the given file (`SEALED-RESULT <line>`). A task run's own
 * output is empty on Coolify (acrobot 76582), so the holder fetches the file and deletes it; even in a public folder it holds only
 * ciphertext. The plan then runs on the holder's machine with the UNAS export (`scripts/k6-helyi-terv.ts` in the repo root). Writes
 * only that file, nothing in the shop. Without the public key, or without the file argument, it refuses.
 */
export default async function exportExistingCustomerKeys({ container, args }: ExecArgs) {
  const outFile = (args ?? [])[0]?.trim()
  if (!outFile) throw new MedusaError(MedusaError.Types.INVALID_DATA, "the output file's path is the one argument")
  if (!K6_EXPORT_PUBLIC_KEY.includes("BEGIN PUBLIC KEY"))
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "no public key: the list is never printed unsealed")
  const customers = container.resolve(Modules.CUSTOMER) as unknown as {
    listCustomers(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<{ email: string | null }[]>
  }
  const emails = new Set<string>()
  for (let skip = 0; ; skip += 500) {
    const page = await customers.listCustomers({}, { select: ["email"], take: 500, skip, order: { id: "ASC" } })
    for (const c of page) if (c.email) emails.add(c.email)
    if (page.length < 500) break
  }
  const existing = await existingCustomersLookup(container)([...emails])
  const hashed = toHashed(existing)
  const counts = { addresses: Object.keys(hashed).length, customers: Object.values(hashed).flat().length }
  // the file holds ONLY the sealed line: it may stand in a public folder for minutes, and even the count is shop data (barracuda
  // 76609); the holder's runner prints the counts after opening it
  writeFileSync(outFile, `SEALED-RESULT ${seal(hashed, K6_EXPORT_PUBLIC_KEY)}\n`, { mode: 0o644 })
  console.log(`MEASURE-RESULT customers ${JSON.stringify(counts)} -> ${outFile}`)
}
