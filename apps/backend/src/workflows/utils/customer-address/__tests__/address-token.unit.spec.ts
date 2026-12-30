import { signLinkToken, signPayload } from "../../google-login/link-token"
import { ADDRESS_TOKEN_DAYS, ADDRESS_TOKEN_KEY_INFO, signAddressToken, verifyAddressToken } from "../address-token"

/*
  WHAT TURNS THIS RED: an expired, altered or foreign-secret token accepted; a Google link's token standing for an address (or the reverse key); a token
  signed with no usable secret; a payload without the customer or the address accepted.
*/
const SECRET = "s".repeat(40)
const PAYLOAD = { customerId: "cus_1", email: "vevo@example.hu" }
const NOW = 1_766_000_000_000
const DAY = 24 * 60 * 60_000

describe("the address token", () => {
  it("names the customer and the address for seven days", () => {
    const token = signAddressToken(PAYLOAD, SECRET, NOW)
    expect(ADDRESS_TOKEN_DAYS).toBe(7)
    expect(verifyAddressToken(token, SECRET, NOW + 7 * DAY)).toEqual(PAYLOAD)
    expect(verifyAddressToken(token, SECRET, NOW + 7 * DAY + 1)).toBeNull()
  })

  it("an altered body, another secret, or no token at all is nothing", () => {
    const token = signAddressToken(PAYLOAD, SECRET, NOW)
    const [body, signature] = token.split(".")
    const other = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), customerId: "cus_2" })).toString("base64url")
    for (const bad of [`${other}.${signature}`, `${token}.x`, body, "", null, undefined, 1]) expect(verifyAddressToken(bad, SECRET, NOW)).toBeNull()
    expect(verifyAddressToken(token, "x".repeat(40), NOW)).toBeNull()
  })

  it("a Google link's token is not one", () => {
    expect(verifyAddressToken(signLinkToken({ ...PAYLOAD, authIdentityId: "a" }, SECRET, NOW), SECRET, NOW)).toBeNull()
  })

  it.each([
    ["another purpose", { purpose: "google-link" }],
    ["no customer", { customerId: undefined }],
    ["no address", { email: undefined }],
    ["no expiry", { exp: undefined }],
  ])("well signed with %s: nothing", (_name, over) => {
    const data = { ...PAYLOAD, purpose: "customer-address", exp: NOW + DAY }
    expect(verifyAddressToken(signPayload(data, SECRET, ADDRESS_TOKEN_KEY_INFO), SECRET, NOW)).toEqual(PAYLOAD)
    expect(verifyAddressToken(signPayload({ ...data, ...over }, SECRET, ADDRESS_TOKEN_KEY_INFO), SECRET, NOW)).toBeNull()
  })

  it("without a usable secret nothing is signed", () => {
    for (const secret of ["", "short", "supersecret"]) expect(() => signAddressToken(PAYLOAD, secret, NOW)).toThrow()
  })
})
