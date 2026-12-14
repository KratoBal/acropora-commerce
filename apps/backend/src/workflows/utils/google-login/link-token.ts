import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * THE CONFIRMATION TOKEN OF A GOOGLE LINK (card 28d69de0; barracuda 71906, acrobot 71908): for a Google address the shop cannot take as proof of a mailbox (anything but gmail.com and googlemail.com), the tie to an existing
 * account waits for a link in a mail to the ADDRESS ITSELF. The token carries what is to be tied (the Google auth identity, the customer, the address), a purpose and an expiry, and is signed with the shop's own secret (HMAC-SHA256,
 * no new dependency). It proves only that whoever opened the mail controls the address; the tie itself is done by the confirm route, which re-reads the identity and the customer. A token used twice does nothing the second time
 * (the identity is already tied then).
 */
export const LINK_TOKEN_PURPOSE = "google-link" as const
export const LINK_TOKEN_MINUTES = 30

export type LinkTokenPayload = {
  authIdentityId: string
  customerId: string
  email: string
}

type Signed = LinkTokenPayload & { purpose: typeof LINK_TOKEN_PURPOSE; exp: number }

const b64 = (buf: Buffer) => buf.toString("base64url")
const sign = (body: string, secret: string) =>
  b64(createHmac("sha256", secret).update(body).digest())

export const signLinkToken = (
  payload: LinkTokenPayload,
  secret: string,
  now: number = Date.now()
): string => {
  if (!secret) throw new Error("no secret to sign the link token with")
  const body = b64(
    Buffer.from(
      JSON.stringify({
        ...payload,
        purpose: LINK_TOKEN_PURPOSE,
        exp: now + LINK_TOKEN_MINUTES * 60_000,
      } satisfies Signed)
    )
  )
  return `${body}.${sign(body, secret)}`
}

/** The payload of a valid, unexpired token of this purpose, or `null` (a bad signature, a bad shape, another purpose, expired). Never throws. */
export const verifyLinkToken = (
  token: string,
  secret: string,
  now: number = Date.now()
): LinkTokenPayload | null => {
  try {
    if (!secret || typeof token !== "string") return null
    const [body, signature, extra] = token.split(".")
    if (!body || !signature || extra !== undefined) return null
    const expected = Buffer.from(sign(body, secret))
    const given = Buffer.from(signature)
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<Signed>
    if (
      data.purpose !== LINK_TOKEN_PURPOSE ||
      typeof data.exp !== "number" ||
      data.exp < now ||
      typeof data.authIdentityId !== "string" ||
      typeof data.customerId !== "string" ||
      typeof data.email !== "string"
    )
      return null
    return { authIdentityId: data.authIdentityId, customerId: data.customerId, email: data.email }
  } catch {
    return null
  }
}
