import { generateKeyPairSync } from "node:crypto"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import exportExistingCustomerKeys from "../../../../scripts/export-existing-customer-keys"
import { addressKey, fromHashed, seal, toHashed, unseal, type HashedExisting } from "../hashed-existing"
import { K6_EXPORT_PUBLIC_KEY } from "../k6-export-public-key"
import { parseCustomerRows, planCustomerImport, type ExistingCustomer } from "../unas-customers"

/*
  THE K6 DRY RUN WITHOUT THE EXPORT IN THE CONTAINER (cutover plan V3; acrobot 76577, 76579). WHAT TURNS THIS RED: the plan made from
  the hashed list differs from the plan made from the shop itself (a kind, a customer id, a count, a problem); a name, phone or plain
  address in the hashed list or in the container's output file; a sealed line that opens without the private key, or a tampered one
  that opens; the container script printing an unsealed list, or running without its output file.
*/
const sor = (unas_id: string, email: string, extra: Record<string, unknown> = {}) => ({
  unas_id,
  email,
  registered_at: "2020-01-01",
  blocked: false,
  payment_restrictions: [],
  ...extra,
})
// the same six rows as the test calibration (agents/nautilus/atadas/k6-proba/sorok-teszt.json, acrobot 76573)
const ROWS = [
  sor("900001", "k6-proba-uj-1@pelda.invalid"),
  sor("900002", "k6-proba-uj-2@pelda.invalid"),
  sor("900003", "Vendeg@Pelda.invalid"),
  sor("900004", "fiok@pelda.invalid"),
  { unas_id: "nem-szam", email: "k6-proba-hibas@pelda.invalid" },
  sor("900006", "k6-proba-uj-1@pelda.invalid"),
  // and two more kinds the calibration had none of: a verified account, and one already linked to this UNAS id
  sor("900007", "ellenorzott@pelda.invalid"),
  sor("900008", "osszekotott@pelda.invalid"),
]
const customer = (id: string, has_account: boolean, verified = false, unas?: string): ExistingCustomer => ({
  id,
  has_account,
  verified,
  metadata: unas ? { unas_customer_id: unas, nickname: "nem kell" } : { nickname: "nem kell" },
  first_name: "Titkos",
  last_name: "Név",
  phone: "+36 30 000 0000",
})
const EXISTING = new Map<string, ExistingCustomer[]>([
  ["vendeg@pelda.invalid", [customer("cus_guest", false)]],
  ["fiok@pelda.invalid", [customer("cus_unverified", true)]],
  ["ellenorzott@pelda.invalid", [customer("cus_verified", true, true)]],
  ["osszekotott@pelda.invalid", [customer("cus_linked", true, true, "900008")]],
  // a shop customer the export does not know: it must not change anything
  ["mas@pelda.invalid", [customer("cus_other", true, true)]],
])
const keys = () =>
  generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } })

describe("the K6 dry run's hashed list", () => {
  it("the plan from the sealed hashed list is the plan from the shop itself, kind by kind and id by id", () => {
    const { rows, problems } = parseCustomerRows(ROWS)
    const direct = planCustomerImport(rows, EXISTING, problems)
    const { publicKey, privateKey } = keys()
    const opened = unseal(seal(toHashed(EXISTING), publicKey), privateKey) as HashedExisting
    const viaHash = planCustomerImport(rows, fromHashed(opened, rows), problems)
    expect(viaHash.counts).toEqual(direct.counts)
    expect(viaHash.items.map((i) => [i.kind, i.customer_id, i.row.unas_id])).toEqual(direct.items.map((i) => [i.kind, i.customer_id, i.row.unas_id]))
    expect(viaHash.problems).toEqual(direct.problems)
    // the calibration's numbers, plus the two extra kinds
    expect(direct.counts).toMatchObject({ create: 2, promote_guest: 1, conflict_unverified_account: 1, annotate_verified: 1, already_linked: 1, problems: 2 })
  })

  it("the hashed list carries the four fields only: no name, phone, other metadata or plain address", () => {
    const text = JSON.stringify(toHashed(EXISTING))
    for (const leak of ["Titkos", "Név", "+36", "nickname", "pelda.invalid", "@"]) expect(text).not.toContain(leak)
    expect(Object.keys(toHashed(EXISTING))).toContain(addressKey("Vendeg@pelda.INVALID"))
  })

  it("a sealed line opens only with its private key, and a tampered one does not open", () => {
    const a = keys()
    const b = keys()
    const line = seal({ x: 1 }, a.publicKey)
    expect(unseal(line, a.privateKey)).toEqual({ x: 1 })
    expect(() => unseal(line, b.privateKey)).toThrow()
    const parts = line.split(".")
    const data = Buffer.from(parts[4], "base64")
    data[0] ^= 1
    parts[4] = data.toString("base64")
    expect(() => unseal(parts.join("."), a.privateKey)).toThrow()
  })

  it("the container script writes only the sealed line to its file (no clear count), and refuses without the file", async () => {
    expect(K6_EXPORT_PUBLIC_KEY).toContain("BEGIN PUBLIC KEY")
    const container = {
      resolve: (name: string) => {
        if (name === "customer")
          return {
            listCustomers: async (filters: Record<string, unknown>, config: { skip?: number }) =>
              (config.skip ?? 0) > 0
                ? []
                : filters.email
                  ? [{ id: "cus_unverified", email: "fiok@pelda.invalid", has_account: true, metadata: null, first_name: "Titkos", last_name: "Név", phone: "+36201234567" }]
                  : [{ email: "fiok@pelda.invalid" }],
          }
        if (name === "auth") return { listProviderIdentities: async () => [], listAuthIdentities: async () => [] }
        throw new Error(`not in this test: ${name}`)
      },
    } as never
    await expect(exportExistingCustomerKeys({ container, args: [] } as never)).rejects.toThrow("output file")
    const file = join(mkdtempSync(join(tmpdir(), "k6-")), "out.log")
    await exportExistingCustomerKeys({ container, args: [file] } as never)
    const out = readFileSync(file, "utf8")
    expect(out).toMatch(/^SEALED-RESULT v1\.\S+\n$/)
    expect(out).not.toContain("MEASURE-RESULT")
    // long enough not to turn up by chance in the sealed base64 ("+36" alone did)
    for (const leak of ["fiok@", "pelda", "Titkos", "+36201234567"]) expect(out).not.toContain(leak)
  })
})
