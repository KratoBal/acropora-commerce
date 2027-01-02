import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto"

/**
 * THE TELEPHONE-ORDER LINK'S TOKEN (telephone orders, plan point 1). Unlike the
 * payment link's (`order-payment/link-token.ts`), this one is ENCRYPTED, not
 * only signed: the payload names a cart, and whoever holds a cart id reads the
 * cart with its address through the Store API, so the id must not be readable
 * from the link. AES-256-GCM also authenticates: a forged or cut token opens to
 * nothing. The key is derived from the payment link's server secret under its
 * own label, so a token of one kind is never a token of the other.
 *
 * The cart keeps only the token's SHA-256 and its deadline (`link.ts`).
 */
export type StaffLinkPayload = {
  cart_id: string
  /** The deadline, epoch milliseconds. */
  expires_at: number
}

const IV_BYTES = 12
const TAG_BYTES = 16

const keyOf = (secret: string) => createHmac("sha256", secret).update("acropora:staff-cart-link:v1").digest()

export const sealStaffLink = (payload: StaffLinkPayload, secret: string): string => {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv)
  const body = Buffer.concat([
    cipher.update(JSON.stringify({ c: payload.cart_id, e: payload.expires_at }), "utf8"),
    cipher.final(),
  ])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url")
}

/** The payload of a token this server sealed; null for anything else. */
export const openStaffLink = (token: string, secret: string): StaffLinkPayload | null => {
  const raw = Buffer.from(token, "base64url")
  if (raw.length <= IV_BYTES + TAG_BYTES) return null
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, IV_BYTES), {
      authTagLength: TAG_BYTES,
    })
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
    const text = Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8")
    const parsed = JSON.parse(text) as { c?: unknown; e?: unknown }
    if (typeof parsed.c !== "string" || typeof parsed.e !== "number") return null
    return { cart_id: parsed.c, expires_at: parsed.e }
  } catch {
    return null
  }
}

export const staffLinkHash = (token: string): string => createHash("sha256").update(token).digest("hex")
