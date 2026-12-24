import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * ONLY THE STOREFRONT'S SERVER MAY ASK (card 99a83bee). The publishable key is public, so anybody can call the Store API, and a caller who may name the guest names
 * a new one for every question: the limits would hold nobody. The storefront therefore signs who is asking (its guest cookie's id, and a hash of the visitor's address,
 * which this backend cannot see) and when.
 *
 * THE VALUE IS `<seconds>.<visitor>.<address>.<signature>`. The storefront makes it (`lib/sutyerak/alairas.ts`); the two apps cannot import each other, so
 * `storefront-signature.unit.spec.ts` pins the format here. The key is made of `STOREFRONT_REVALIDATE_SECRET`, the secret both apps already hold, under a label of its
 * own. Without it nothing is valid.
 */
export const SUTYERAK_HEADER = "x-acropora-sutyerak"
const LABEL = "domain:acropora-sutyerak:v1"
/** How long a signed request is good for, both ways, so that two clocks a little apart still agree. */
const MAX_AGE_S = 5 * 60

export const sutyerakSecret = (env: NodeJS.ProcessEnv = process.env): string | null =>
  env.STOREFRONT_REVALIDATE_SECRET?.trim() || null

export const signVisitor = (secret: string, seconds: number, visitor: string, address: string): string => {
  const text = `${seconds}.${visitor}.${address}`
  const key = createHmac("sha256", secret).update(LABEL).digest("hex")
  return `${text}.${createHmac("sha256", key).update(text).digest("hex")}`
}

export type Visitor = { visitor: string; address: string }

export const verifiedVisitor = (
  value: string | string[] | undefined,
  secret: string | null = sutyerakSecret(),
  now: number = Date.now()
): Visitor | null => {
  if (!secret || typeof value !== "string") return null
  const [seconds, visitor, address] = value.split(".")
  if (!/^\d{1,12}$/.test(seconds ?? "") || ![visitor, address].every((id) => /^[a-f0-9]{32}$/.test(id ?? ""))) return null
  if (Math.abs(now / 1000 - Number(seconds)) > MAX_AGE_S) return null
  const right = Buffer.from(signVisitor(secret, Number(seconds), visitor!, address!))
  const given = Buffer.from(value)
  return right.length === given.length && timingSafeEqual(right, given) ? { visitor: visitor!, address: address! } : null
}
