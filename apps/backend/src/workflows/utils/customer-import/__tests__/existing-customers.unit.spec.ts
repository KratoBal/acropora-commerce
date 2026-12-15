import { Modules } from "@medusajs/framework/utils"

import { existingCustomersLookup } from "../existing-customers"

/*
  WHAT TURNS THIS RED (barracuda 74709): an account taken as VERIFIED without a `verified_at` record for ITS OWN identity: a record
  that is not verified, a verified record of another identity or another address, an identity not bound to this customer, or a guest
  taken as verified. The import writes on a verified account, so a wrong "verified" here hands an old customer to a newcomer.
*/
type Customer = { id: string; email: string; has_account: boolean; metadata?: Record<string, unknown> | null }
type Identity = { entity_id: string; auth_identity: { id: string; app_metadata: Record<string, unknown> | null } }
type Verification = { auth_identity_id: string; entity_id: string; verified_at: string | null }

const lookupWith = (customers: Customer[], identities: Identity[], verifications: Verification[]) => {
  const container = {
    resolve: (key: string) => {
      if (key === Modules.CUSTOMER)
        return {
          // the shop, page by page, every customer (the lookup compares the addresses itself)
          listCustomers: async (_f: unknown, config: { take: number; skip: number }) =>
            customers
              .slice(config.skip, config.skip + config.take)
              .map((c) => ({ first_name: null, last_name: null, phone: null, metadata: null, ...c })),
        }
      if (key === Modules.AUTH)
        return {
          listProviderIdentities: async (f: { entity_id: string }) => identities.filter((i) => i.entity_id === f.entity_id),
          listAuthVerifications: async (f: { auth_identity_id: string }) =>
            verifications.filter((v) => v.auth_identity_id === f.auth_identity_id),
        }
      throw new Error(key)
    },
  } as never
  return existingCustomersLookup(container)
}

const id = (aid: string, email: string, customerId: string | null): Identity => ({
  entity_id: email,
  auth_identity: { id: aid, app_metadata: customerId ? { customer_id: customerId } : null },
})

describe("existingCustomersLookup: every spelling of the address (barracuda on #1094)", () => {
  it("finds an account stored as Foo@Example.test for the row's foo@example.test, across pages, and nothing else", async () => {
    const filler = Array.from({ length: 600 }, (_, i) => ({ id: `x${i}`, email: `x${i}@example.test`, has_account: false }))
    const map = await lookupWith(
      [...filler, { id: "c1", email: "Foo@Example.test", has_account: true }, { id: "g1", email: "FOO@example.TEST", has_account: false }],
      [],
      []
    )(["foo@example.test"])
    expect(map.get("foo@example.test")!.map((c) => c.id)).toEqual(["c1", "g1"])
    expect([...map.keys()]).toEqual(["foo@example.test"])
  })
})

describe("existingCustomersLookup: verified only by the account's own verified record", () => {
  it("verified: a bound identity with a verified_at record for the same address", async () => {
    const map = await lookupWith(
      [{ id: "c1", email: "a@example.test", has_account: true }],
      [id("ai1", "a@example.test", "c1")],
      [{ auth_identity_id: "ai1", entity_id: "a@example.test", verified_at: "2026-12-01T00:00:00Z" }]
    )(["a@example.test"])
    expect(map.get("a@example.test")!.map((c) => [c.id, c.verified])).toEqual([["c1", true]])
  })

  it("verified also when the identity was signed up in the account's own mixed letter case (barracuda on #1095)", async () => {
    const map = await lookupWith(
      [{ id: "c1", email: "Foo@Example.test", has_account: true }],
      [id("ai1", "Foo@Example.test", "c1")],
      [{ auth_identity_id: "ai1", entity_id: "Foo@Example.test", verified_at: "2026-12-01T00:00:00Z" }]
    )(["foo@example.test"])
    expect(map.get("foo@example.test")!.map((c) => c.verified)).toEqual([true])
  })

  it("NOT verified: no record, a record without verified_at, another identity's record, another address, an unbound identity, a guest", async () => {
    const cases: [Customer[], Identity[], Verification[]][] = [
      [[{ id: "c1", email: "a@example.test", has_account: true }], [id("ai1", "a@example.test", "c1")], []],
      [[{ id: "c1", email: "a@example.test", has_account: true }], [id("ai1", "a@example.test", "c1")], [{ auth_identity_id: "ai1", entity_id: "a@example.test", verified_at: null }]],
      [[{ id: "c1", email: "a@example.test", has_account: true }], [id("ai1", "a@example.test", "c1"), id("ai2", "a@example.test", "c2")], [{ auth_identity_id: "ai2", entity_id: "a@example.test", verified_at: "2026-12-01T00:00:00Z" }]],
      [[{ id: "c1", email: "a@example.test", has_account: true }], [id("ai1", "a@example.test", "c1")], [{ auth_identity_id: "ai1", entity_id: "other@example.test", verified_at: "2026-12-01T00:00:00Z" }]],
      [[{ id: "c1", email: "a@example.test", has_account: true }], [id("ai1", "a@example.test", null)], [{ auth_identity_id: "ai1", entity_id: "a@example.test", verified_at: "2026-12-01T00:00:00Z" }]],
      [[{ id: "g1", email: "a@example.test", has_account: false }], [id("ai1", "a@example.test", "g1")], [{ auth_identity_id: "ai1", entity_id: "a@example.test", verified_at: "2026-12-01T00:00:00Z" }]],
    ]
    for (const [i, [customers, identities, verifications]] of cases.entries()) {
      const map = await lookupWith(customers, identities, verifications)(["a@example.test"])
      expect([i, map.get("a@example.test")!.map((c) => c.verified)]).toEqual([i, [false]])
    }
  })
})
