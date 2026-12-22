import {
  type CustomerImportService,
  type ExistingCustomer,
  addressesOf,
  applyCustomerImport,
  applyRefusal,
  decodeImportInput,
  parseCustomerRows,
  planCustomerImport,
  spellingsOf,
  splitName,
} from "../unas-customers"

/*
  WHAT TURNS THIS RED (V1 K6, task commerce-vevo-migracio; plan v3, barracuda 74709/74714): an UNAS id, an address or anything else
  written on an account whose identity is NOT verified (anybody can register an old customer's address; the K7 points would follow);
  that conflict not counted on its own; a guest not promoted, or an account touched beyond its UNAS id; a second run writing again; a
  row whose verdict changed between the plan and the apply written anyway; an apply whose counts do not repeat the plan, or with
  problems; the company's tax number elsewhere than `metadata.tax_id`; a full address in a problem. Every person here is made up.
*/
const row = (over: Record<string, unknown> = {}) => ({
  unas_id: "101",
  email: "Anna@Example.test",
  username: "anna@example.test",
  name: "Teszt Anna Mária",
  phone: "+36000000000",
  registered_at: "2021.03.04 12:00:00",
  last_login_at: null,
  blocked: false,
  group_id: null,
  direct_discount: null,
  payment_restrictions: [],
  shipping: { name: "Teszt Anna", zip: "1000", city: "Próbaváros", street: "Kitalált utca 1.", country_code: "HU", customer_type: null, tax_number: null },
  invoice: null,
  ...over,
})
const rowsOf = (...r: Record<string, unknown>[]) => parseCustomerRows(r)

const customer = (over: Partial<ExistingCustomer>): ExistingCustomer => ({
  id: "cus_1",
  has_account: true,
  metadata: null,
  first_name: null,
  last_name: null,
  phone: null,
  verified: false,
  ...over,
})

describe("parseCustomerRows and the mapping", () => {
  it("lowercases the address, keeps a row it can take, and names (masked) the one it cannot", () => {
    const { rows, problems } = rowsOf(row(), row({ unas_id: "102" }), row({ email: "nem-cim", unas_id: "103" }))
    expect(rows.map((r) => r.email)).toEqual(["anna@example.test"])
    expect(problems).toEqual([
      { line: 2, reason: "the address is on two rows", email: "a***@example.test" },
      { line: 3, reason: "no valid address or UNAS id" },
    ])
  })

  it("splits a Hungarian name: the family name first", () => {
    expect([splitName("Teszt Anna Mária"), splitName("Anna"), splitName(null)]).toEqual([
      { last_name: "Teszt", first_name: "Anna Mária" },
      { first_name: "Anna", last_name: "" },
      { first_name: "", last_name: "" },
    ])
  })

  it("a company's invoice address carries the company and the tax number on metadata.tax_id; equal addresses are one", () => {
    const company = { name: "Teszt Kft.", zip: "2000", city: "Cégváros", street: "Iroda tér 2.", country_code: "hu", customer_type: "company", tax_number: "12345678-1-12" }
    const [r] = rowsOf(row({ invoice: company })).rows
    const addresses = addressesOf(r!)
    expect(addresses.map((a) => [a.company, a.is_default_shipping, a.is_default_billing, a.metadata])).toEqual([
      [null, true, false, undefined],
      ["Teszt Kft.", false, true, { tax_id: "12345678-1-12" }],
    ])
    const [same] = rowsOf(row({ invoice: row().shipping })).rows
    expect(addressesOf(same!).map((a) => [a.is_default_shipping, a.is_default_billing])).toEqual([[true, true]])
  })
})

describe("planCustomerImport", () => {
  const plan = (existing: ExistingCustomer[]) =>
    planCustomerImport(rowsOf(row()).rows, new Map([["anna@example.test", existing]]))

  it("new address: create; a guest only: promote; a verified account: annotate; the same UNAS id: already linked", () => {
    expect(plan([]).items[0]!.kind).toBe("create")
    expect(plan([customer({ id: "g", has_account: false })]).items[0]!).toMatchObject({ kind: "promote_guest", customer_id: "g" })
    expect(plan([customer({ verified: true })]).items[0]!.kind).toBe("annotate_verified")
    expect(plan([customer({ metadata: { unas_customer_id: "101" } })]).items[0]!.kind).toBe("already_linked")
  })

  it("an account whose identity is NOT verified is a conflict, on its own counter, not a problem", () => {
    const p = plan([customer({ verified: false }), customer({ id: "g", has_account: false })])
    expect(p.items[0]!.kind).toBe("conflict_unverified_account")
    expect(p.counts).toMatchObject({ conflict_unverified_account: 1, annotate_verified: 0, problems: 0 })
  })

  it("two accounts, two guests, or another UNAS id on the account are problems, masked", () => {
    expect(plan([customer({ id: "a" }), customer({ id: "b" })]).problems).toEqual([
      { line: 1, reason: "two accounts with the address", email: "a***@example.test" },
    ])
    expect(plan([customer({ id: "g1", has_account: false }), customer({ id: "g2", has_account: false })]).counts.problems).toBe(1)
    expect(plan([customer({ verified: true, metadata: { unas_customer_id: "999" } })]).problems[0]!.reason).toBe(
      "the account carries another UNAS id"
    )
  })
})

describe("decodeImportInput and applyRefusal", () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64")
  it("plan by default; apply needs the three counts, repeated, and no problem", () => {
    expect(decodeImportInput(b64({ file: "/x" }))).toEqual({ mode: "plan", file: "/x" })
    expect(() => decodeImportInput(b64({ mode: "apply", file: "/x", confirm_create: 1 }))).toThrow("confirm_promote_guest")
    const p = planCustomerImport(rowsOf(row()).rows, new Map())
    const ok = decodeImportInput(b64({ mode: "apply", file: "/x", confirm_create: 1, confirm_promote_guest: 0, confirm_annotate_verified: 0 }))
    if (ok.mode !== "apply") throw new Error("mode")
    expect(applyRefusal(ok, p)).toBeNull()
    expect(applyRefusal({ ...ok, confirm_create: 2 }, p)).toContain("does not repeat")
    expect(applyRefusal(ok, { ...p, counts: { ...p.counts, problems: 1 } })).toContain("problems")
  })
})

/** A fake shop: the customers by address, and the writes, applied to it (so a second run sees the first one's result). */
const shop = (customers: (ExistingCustomer & { email: string })[]) => {
  const writes: { op: string; id?: string; data: unknown }[] = []
  let next = 1
  const service: CustomerImportService = {
    listCustomers: async () => [],
    createCustomers: async (data) =>
      data.map((d) => {
        writes.push({ op: "create", data: d })
        const id = `cus_new_${next++}`
        customers.push({ ...customer({ id, metadata: d.metadata as Record<string, unknown> }), email: String(d.email) })
        return { id }
      }),
    updateCustomers: async (id, data) => {
      writes.push({ op: "update", id, data })
      const c = customers.find((x) => x.id === id)!
      Object.assign(c, data)
      return c
    },
    createCustomerAddresses: async (data) => {
      writes.push({ op: "addresses", data })
      return data
    },
  }
  const lookup = async (emails: string[]) =>
    new Map(emails.map((e) => [e, customers.filter((c) => c.email === e).map(({ email: _e, ...c }) => ({ ...c }))]))
  return { service, lookup, writes, customers }
}

describe("applyCustomerImport", () => {
  it("creates, promotes the guest, annotates ONLY the verified account's UNAS id, and writes nothing on the unverified one", async () => {
    const s = shop([
      { ...customer({ id: "guest", has_account: false, first_name: "Már", metadata: { x: 1 } }), email: "guest@example.test" },
      { ...customer({ id: "ver", verified: true, first_name: "Saját", metadata: { y: 2 } }), email: "ver@example.test" },
      { ...customer({ id: "unver", verified: false }), email: "unver@example.test" },
    ])
    const { rows } = rowsOf(
      row(),
      row({ unas_id: "102", email: "guest@example.test" }),
      row({ unas_id: "103", email: "ver@example.test" }),
      row({ unas_id: "104", email: "unver@example.test" })
    )
    const plan = planCustomerImport(rows, await s.lookup(rows.map((r) => r.email)))
    expect(plan.counts).toMatchObject({ create: 1, promote_guest: 1, annotate_verified: 1, conflict_unverified_account: 1 })
    expect(await applyCustomerImport(s.service, s.lookup, plan)).toEqual({ created: 1, promoted: 1, annotated: 1, changed_meanwhile: 0 })

    expect(s.writes.some((w) => w.id === "unver")).toBe(false)
    const ver = s.writes.filter((w) => w.id === "ver")
    expect(ver).toEqual([
      {
        op: "update",
        id: "ver",
        data: { metadata: { y: 2, unas_customer_id: "103", unas_username: "anna@example.test", unas_import: "unas-import-2026-12-15", unas_identity: "verified", unas_import_action: "annotated" } },
      },
    ])
    const guest = s.writes.find((w) => w.id === "guest")!.data as Record<string, unknown>
    expect(guest).toMatchObject({ has_account: true, first_name: "Már", metadata: { x: 1, unas_customer_id: "102", unas_identity: "imported", unas_import_action: "promoted" } })
    const created = s.writes.find((w) => w.op === "create")!.data as Record<string, unknown>
    expect(created).toMatchObject({
      email: "anna@example.test",
      has_account: true,
      last_name: "Teszt",
      first_name: "Anna Mária",
      metadata: { unas_customer_id: "101", unas_identity: "imported", unas_import_action: "created" },
    })
    expect((created.addresses as unknown[]).length).toBe(1)

    // a second run: every row is already linked or still a conflict, nothing is written
    const again = planCustomerImport(rows, await s.lookup(rows.map((r) => r.email)))
    expect(again.counts).toMatchObject({ create: 0, promote_guest: 0, annotate_verified: 0, already_linked: 3, conflict_unverified_account: 1 })
  })

  it("a guest stored in the address's UNAS spelling (not lowercase) is found and promoted, not duplicated", async () => {
    const s = shop([{ ...customer({ id: "g", has_account: false }), email: "Anna@Example.test" }])
    const lookup = async (emails: string[]) => {
      const out = new Map<string, ExistingCustomer[]>()
      for (const c of s.customers.filter((x) => emails.includes(x.email))) {
        const { email, ...rest } = c
        out.set(email.toLowerCase(), [...(out.get(email.toLowerCase()) ?? []), rest])
      }
      return out
    }
    const { rows } = rowsOf(row({ email_as_written: "Anna@Example.test" }))
    const plan = planCustomerImport(rows, await lookup(spellingsOf(rows)))
    expect(plan.items[0]).toMatchObject({ kind: "promote_guest", customer_id: "g" })
    expect(await applyCustomerImport(s.service, lookup, plan)).toMatchObject({ created: 0, promoted: 1 })
  })

  it("a row whose verdict changed since the plan (somebody signed up meanwhile) is not written, and is counted", async () => {
    const s = shop([])
    const { rows } = rowsOf(row())
    const plan = planCustomerImport(rows, await s.lookup(["anna@example.test"]))
    s.customers.push({ ...customer({ id: "newcomer", verified: false }), email: "anna@example.test" })
    expect(await applyCustomerImport(s.service, s.lookup, plan)).toEqual({ created: 0, promoted: 0, annotated: 0, changed_meanwhile: 1 })
    expect(s.writes).toEqual([])
  })
})
