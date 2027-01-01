import { createHmac, timingSafeEqual } from "node:crypto"

/**
 * "THIS CALL COMES FROM THE STOREFRONT'S SERVER": `<seconds>.<signature>` in a header, made of the secret both apps already hold
 * (`STOREFRONT_REVALIDATE_SECRET`) under a label of the caller's own, so one door's signature opens no other. The storefront makes it in
 * `lib/util/kirakat-alairas.ts`; the two apps cannot import each other, so the specs of both hold the same recorded values.
 */
/** How long a signature is good for, both ways, so that two clocks a little apart still agree. */
const MAX_AGE_S = 5 * 60

export const signStorefrontCall = (label: string, secret: string, seconds: number): string => {
  const key = createHmac("sha256", secret).update(label).digest("hex")
  return `${seconds}.${createHmac("sha256", key).update(String(seconds)).digest("hex")}`
}

export const storefrontCallSigned = (label: string, value: string | string[] | undefined, secret: string, now: number): boolean => {
  const seconds = typeof value === "string" ? value.split(".")[0]! : ""
  if (!/^\d{1,12}$/.test(seconds) || Math.abs(now / 1000 - Number(seconds)) > MAX_AGE_S) return false
  const right = Buffer.from(signStorefrontCall(label, secret, Number(seconds)))
  const given = Buffer.from(value as string)
  return right.length === given.length && timingSafeEqual(right, given)
}
