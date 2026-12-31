import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto"

/**
 * THE CONFIRMATION TOKEN OF A GOOGLE LINK (card 28d69de0; barracuda 71906, acrobot 71908): for a Google address the shop cannot take as proof of a mailbox (anything but gmail.com and googlemail.com), the tie to an existing
 * account waits for a link in a mail to the ADDRESS ITSELF. The token carries what is to be tied (the Google auth identity, the customer, the address), a purpose and an expiry, and is signed with the shop's own secret (HMAC-SHA256,
 * no new dependency). It proves only that whoever opened the mail controls the address; the tie itself is done by the confirm route, which re-reads the identity and the customer. A token used twice does nothing the second time
 * (the identity is already tied then).
 *
 * THE KEY IS DERIVED, NOT THE SECRET ITSELF (slice 3, the card's pre-launch list): the shop's JWT secret also signs its auth tokens, so the link token is signed with a key derived from it for this one purpose (HKDF-SHA256,
 * `LINK_TOKEN_KEY_INFO`). A signature of one can never stand for the other, and a leaked link token tells nothing about the JWT key. Medusa's development default (`supersecret`, which it uses when JWT_SECRET is unset outside
 * production) is no secret at all: with it nothing is signed and nothing verifies, so a shop without a real secret sends no link rather than a forgeable one.
 */
export const LINK_TOKEN_PURPOSE = "google-link" as const
export const LINK_TOKEN_MINUTES = 30

export type LinkTokenPayload = {
  authIdentityId: string
  customerId: string
  email: string
}

type Signed = LinkTokenPayload & { purpose: typeof LINK_TOKEN_PURPOSE; exp: number }

/** The HKDF `info` of the link token's key: a new purpose gets a new string, and so its own key. */
export const LINK_TOKEN_KEY_INFO = "acropora google-link token v1"
/** Medusa's fallback when JWT_SECRET is unset outside production (framework config.js): not a secret. */
const MEDUSA_DEFAULT_SECRET = "supersecret"

/**
 * The shortest secret that may sign (barracuda 73985): HKDF spreads a secret's strength over the key, it adds none, so a short hand-typed
 * JWT_SECRET ("abc123") would make a guessable link key. 32 characters is what a generated secret has at the least.
 */
export const MIN_LINK_SECRET_LENGTH = 32

/** Whether a secret can sign: at least `MIN_LINK_SECRET_LENGTH` characters, and not Medusa's well-known default. */
export const usableLinkSecret = (secret: string): boolean =>
  typeof secret === "string" && secret.length >= MIN_LINK_SECRET_LENGTH && secret !== MEDUSA_DEFAULT_SECRET

/** The signing key derived from the shop's secret for this purpose only. */
export const linkTokenKey = (secret: string, info: string = LINK_TOKEN_KEY_INFO): Buffer =>
  Buffer.from(hkdfSync("sha256", secret, "", info, 32))

const b64 = (buf: Buffer) => buf.toString("base64url")
const sign = (body: string, secret: string, info: string) =>
  b64(createHmac("sha256", linkTokenKey(secret, info)).update(body).digest())

/** A payload and its signature under the key of one purpose (`info`). The caller has checked the secret (`usableLinkSecret`). */
export const signPayload = (data: Record<string, unknown>, secret: string, info: string): string => {
  const body = b64(Buffer.from(JSON.stringify(data)))
  return `${body}.${sign(body, secret, info)}`
}

/** What a well-signed token of this purpose holds, or `null` (a bad signature or shape, no usable secret). The caller checks the fields. Never throws. */
export const openSigned = (token: unknown, secret: string, info: string): Record<string, unknown> | null => {
  try {
    if (!usableLinkSecret(secret) || typeof token !== "string") return null
    const [body, signature, extra] = token.split(".")
    if (!body || !signature || extra !== undefined) return null
    const expected = Buffer.from(sign(body, secret, info))
    const given = Buffer.from(signature)
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
    const data: unknown = JSON.parse(Buffer.from(body, "base64url").toString("utf8"))
    return data && typeof data === "object" ? (data as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export const signLinkToken = (
  payload: LinkTokenPayload,
  secret: string,
  now: number = Date.now()
): string => {
  if (!usableLinkSecret(secret)) throw new Error("no usable secret to sign the link token with")
  return signPayload(
    { ...payload, purpose: LINK_TOKEN_PURPOSE, exp: now + LINK_TOKEN_MINUTES * 60_000 } satisfies Signed,
    secret,
    LINK_TOKEN_KEY_INFO
  )
}

/** The payload of a valid, unexpired token of this purpose, or `null` (a bad signature, a bad shape, another purpose, expired). Never throws. */
export const verifyLinkToken = (
  token: string,
  secret: string,
  now: number = Date.now()
): LinkTokenPayload | null => {
  const data = openSigned(token, secret, LINK_TOKEN_KEY_INFO) as Partial<Signed> | null
  if (
    !data ||
    data.purpose !== LINK_TOKEN_PURPOSE ||
    typeof data.exp !== "number" ||
    data.exp < now ||
    typeof data.authIdentityId !== "string" ||
    typeof data.customerId !== "string" ||
    typeof data.email !== "string"
  )
    return null
  return { authIdentityId: data.authIdentityId, customerId: data.customerId, email: data.email }
}
