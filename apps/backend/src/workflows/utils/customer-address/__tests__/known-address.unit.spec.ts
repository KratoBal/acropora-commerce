import { Modules } from "@medusajs/framework/utils"

import { addressConfirmed, addressKnown, addressMarked, importedCustomer } from "../known-address"

/*
  WHAT TURNS THIS RED: a mark for another address, an empty or a non-text one, or an empty address counting as confirmed; the auth module's record of
  another customer's identity, of another address, or without a time counting; an imported customer counting as CONFIRMED BY ITS OWNER (its old password
  would be trusted at a Google tie); any `unas_identity` but the import's own two making a customer known.
*/
type Way = { entity_id: string; customer: string | null; verified_at?: string | null; record?: string }
const withWays = (ways: Way[] = []) => {
  const asked: string[] = []
  return {
    asked,
    container: {
      resolve: (key: string): any => {
        if (key !== Modules.AUTH) throw new Error(key)
        return {
          listProviderIdentities: async ({ entity_id }: { entity_id: string }) => {
            asked.push(entity_id)
            return ways
              .filter((way) => way.entity_id === entity_id)
              .map((way, i) => ({ entity_id, auth_identity: { id: `ai_${i}`, app_metadata: way.customer ? { customer_id: way.customer } : null } }))
          },
          listAuthVerifications: async ({ entity_id }: { entity_id: string }) =>
            ways.filter((way) => way.entity_id === entity_id).map((way) => ({ entity_id: way.record ?? entity_id, verified_at: way.verified_at ?? null })),
        }
      },
    },
  }
}
const row = (metadata: Record<string, unknown> | null, email: string | null = "Vevo@Example.hu") => ({ id: "cus_1", email, metadata })

describe("the mark", () => {
  it.each([
    [{ acropora_verified_email: "vevo@example.hu" }, true],
    [{ acropora_verified_email: "Vevo@Example.hu" }, false],
    [{ acropora_verified_email: "regi@example.hu" }, false],
    [{ acropora_verified_email: "" }, false],
    [{ acropora_verified_email: true }, false],
    [null, false],
  ])("%j: %s", async (metadata, confirmed) => {
    expect(addressMarked(row(metadata))).toBe(confirmed)
    expect(await addressConfirmed(withWays().container, row(metadata))).toBe(confirmed)
  })

  it("no address is never confirmed, not even by an empty mark, and nothing is read for it", async () => {
    const { container, asked } = withWays()
    for (const email of [null, "", "  "]) expect(await addressConfirmed(container, row({ acropora_verified_email: "" }, email))).toBe(false)
    expect(asked).toEqual([])
  })
})

describe("the auth module's own record", () => {
  const at = "2026-12-01T00:00:00Z"
  it("counts for this customer's identity with this address, in the stored and in the lower-case spelling", async () => {
    for (const entity_id of ["Vevo@Example.hu", "vevo@example.hu"])
      expect(await addressConfirmed(withWays([{ entity_id, customer: "cus_1", verified_at: at }]).container, row(null))).toBe(true)
  })
  it.each<[string, Way]>([
    ["another customer's identity", { entity_id: "vevo@example.hu", customer: "cus_2", verified_at: at }],
    ["an identity of nobody", { entity_id: "vevo@example.hu", customer: null, verified_at: at }],
    ["a record without a time", { entity_id: "vevo@example.hu", customer: "cus_1" }],
    ["a record of another address", { entity_id: "vevo@example.hu", customer: "cus_1", verified_at: at, record: "mas@example.hu" }],
  ])("%s does not count", async (_name, way) => {
    expect(await addressConfirmed(withWays([way]).container, row(null))).toBe(false)
  })
})

describe("a customer brought over from the old shop", () => {
  it.each(["imported", "verified"])("%s: known, but not confirmed by its owner", async (unas_identity) => {
    const { container } = withWays()
    expect(await addressKnown(container, row({ unas_identity }))).toBe(true)
    expect(await addressConfirmed(container, row({ unas_identity }))).toBe(false)
  })
  it("any other value is not the import's", async () => {
    for (const unas_identity of ["x", "", true, null]) {
      expect(importedCustomer({ metadata: { unas_identity } })).toBe(false)
      expect(await addressKnown(withWays().container, row({ unas_identity }))).toBe(false)
    }
  })
})
