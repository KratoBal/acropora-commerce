import { linkTokenKey, signLinkToken, verifyLinkToken, LINK_TOKEN_MINUTES } from "../link-token"

const P = { authIdentityId: "authid_1", customerId: "cus_1", email: "vevo@ceg.example.invalid" }
const SECRET = "titok-a-tesztben-legalabb-harminckettő-jel"
const T0 = 1_800_000_000_000

/**
 * A MEGEROSITO TOKEN (card 28d69de0). MI PIROSIT: ha masik titokkal alairt, megvaltoztatott torzsu, lejart, mas celu vagy csonka token elfogadodna; ha az alairas-ellenorzes kimaradna; ha a lejarat nem szamitana.
 */
describe("the Google link token", () => {
  it("round-trips within its life", () => {
    const t = signLinkToken(P, SECRET, T0)
    expect(verifyLinkToken(t, SECRET, T0 + 1000)).toEqual(P)
    expect(verifyLinkToken(t, SECRET, T0 + LINK_TOKEN_MINUTES * 60_000 - 1)).toEqual(P)
  })

  it("expired is refused", () => {
    expect(verifyLinkToken(signLinkToken(P, SECRET, T0), SECRET, T0 + LINK_TOKEN_MINUTES * 60_000 + 1)).toBeNull()
  })

  it("another secret, a changed body, a changed signature, junk and an empty secret are refused", () => {
    const t = signLinkToken(P, SECRET, T0)
    const [body, sig] = t.split(".")
    const forged = Buffer.from(JSON.stringify({ ...P, customerId: "cus_victim", purpose: "google-link", exp: T0 + 1e9 })).toString("base64url")
    expect(verifyLinkToken(t, "masik-titok-ami-szinten-legalabb-harminckettő", T0)).toBeNull()
    expect(verifyLinkToken(`${forged}.${sig}`, SECRET, T0)).toBeNull()
    expect(verifyLinkToken(`${body}.${sig.slice(0, -2)}xx`, SECRET, T0)).toBeNull()
    expect(verifyLinkToken(`${body}.${sig}.x`, SECRET, T0)).toBeNull()
    for (const junk of ["", "x", "a.b", "....", "{}"]) expect(verifyLinkToken(junk, SECRET, T0)).toBeNull()
    expect(verifyLinkToken(t, "", T0)).toBeNull()
    expect(() => signLinkToken(P, "", T0)).toThrow()
  })

  it("a validly signed token of another purpose is refused", () => {
    const { createHmac } = require("node:crypto") as typeof import("node:crypto")
    const body = Buffer.from(JSON.stringify({ ...P, purpose: "password-reset", exp: T0 + 1e6 })).toString("base64url")
    const sig = createHmac("sha256", linkTokenKey(SECRET)).update(body).digest().toString("base64url")
    expect(verifyLinkToken(`${body}.${sig}`, SECRET, T0)).toBeNull()
    // the same body with the right purpose and the same key verifies: the refusal above is the purpose's, not the key's
    const good = Buffer.from(JSON.stringify({ ...P, purpose: "google-link", exp: T0 + 1e6 })).toString("base64url")
    const goodSig = createHmac("sha256", linkTokenKey(SECRET)).update(good).digest().toString("base64url")
    expect(verifyLinkToken(`${good}.${goodSig}`, SECRET, T0)).toEqual(P)
  })

  it("the key is DERIVED (slice 3): a body signed with the secret itself, as the JWT key signs, is refused", () => {
    const { createHmac } = require("node:crypto") as typeof import("node:crypto")
    const body = Buffer.from(JSON.stringify({ ...P, purpose: "google-link", exp: T0 + 1e6 })).toString("base64url")
    const raw = createHmac("sha256", SECRET).update(body).digest().toString("base64url")
    expect(verifyLinkToken(`${body}.${raw}`, SECRET, T0)).toBeNull()
    expect(linkTokenKey(SECRET).equals(Buffer.from(SECRET))).toBe(false)
    expect(linkTokenKey(SECRET)).toHaveLength(32)
  })

  it("a secret shorter than 32 characters signs nothing and verifies nothing (barracuda 73985); 32 does", () => {
    const short = "a".repeat(31)
    expect(() => signLinkToken(P, short, T0)).toThrow()
    const { createHmac } = require("node:crypto") as typeof import("node:crypto")
    const body = Buffer.from(JSON.stringify({ ...P, purpose: "google-link", exp: T0 + 1e6 })).toString("base64url")
    const sig = createHmac("sha256", linkTokenKey(short)).update(body).digest().toString("base64url")
    expect(verifyLinkToken(`${body}.${sig}`, short, T0)).toBeNull()
    const enough = "a".repeat(32)
    expect(verifyLinkToken(signLinkToken(P, enough, T0), enough, T0)).toEqual(P)
  })

  it("Medusa's default secret signs nothing and verifies nothing", () => {
    expect(() => signLinkToken(P, "supersecret", T0)).toThrow()
    const { createHmac } = require("node:crypto") as typeof import("node:crypto")
    const body = Buffer.from(JSON.stringify({ ...P, purpose: "google-link", exp: T0 + 1e6 })).toString("base64url")
    const sig = createHmac("sha256", linkTokenKey("supersecret")).update(body).digest().toString("base64url")
    expect(verifyLinkToken(`${body}.${sig}`, "supersecret", T0)).toBeNull()
  })
})
