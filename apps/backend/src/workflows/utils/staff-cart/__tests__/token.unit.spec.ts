import { openStaffLink, sealStaffLink, staffLinkHash } from "../token"

const SECRET = "made-up-secret-for-the-staff-link-tests-0000" // scan-secrets: allow - a made-up test value
const PAYLOAD = { cart_id: "cart_kitalalt_01", expires_at: 1_800_000_000_000 }

describe("the telephone-order link's token", () => {
  it("opens to what was sealed, and no two seals are the same string", () => {
    const first = sealStaffLink(PAYLOAD, SECRET)
    const second = sealStaffLink(PAYLOAD, SECRET)
    expect(openStaffLink(first, SECRET)).toEqual(PAYLOAD)
    expect(openStaffLink(second, SECRET)).toEqual(PAYLOAD)
    expect(first).not.toBe(second)
    expect(staffLinkHash(first)).not.toBe(staffLinkHash(second))
  })

  it("does not carry the cart id readably", () => {
    const token = sealStaffLink(PAYLOAD, SECRET)
    expect(Buffer.from(token, "base64url").toString("latin1")).not.toContain("cart_kitalalt")
    expect(token).not.toContain(Buffer.from(PAYLOAD.cart_id).toString("base64url").slice(0, 8))
  })

  it.each([
    ["another secret", (token: string) => openStaffLink(token, `${SECRET}x`)],
    ["a changed byte", (token: string) => {
      const raw = Buffer.from(token, "base64url")
      raw[raw.length - 1] ^= 1
      return openStaffLink(raw.toString("base64url"), SECRET)
    }],
    ["a cut token", (token: string) => openStaffLink(token.slice(0, 20), SECRET)],
    ["something else", () => openStaffLink("not-a-token", SECRET)],
    ["nothing", () => openStaffLink("", SECRET)],
  ])("opens to nothing with %s", (_name, open) => {
    expect(open(sealStaffLink(PAYLOAD, SECRET))).toBeNull()
  })
})
