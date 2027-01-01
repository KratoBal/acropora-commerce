import { openSigned, signPayload, usableLinkSecret } from "../google-login/link-token"

/**
 * THE LINK OF THE ADDRESS CONFIRMATION (task megerositett-cim): which account, which address, until when, signed with the shop's secret
 * under a key of its own (`link-token.ts`: HKDF, one `info` per purpose), so no other link's token can stand for this one.
 *
 * THE LINK ALONE CONFIRMS NOTHING: the route takes it only from the signed-in holder of the account it names. With both, the one
 * who confirms has read the mail AND knows the account's password.
 */
export const ADDRESS_TOKEN_PURPOSE = "customer-address" as const
export const ADDRESS_TOKEN_KEY_INFO = "acropora customer-address token v1"
export const ADDRESS_TOKEN_DAYS = 7

export type AddressTokenPayload = { customerId: string; email: string }

export const signAddressToken = (payload: AddressTokenPayload, secret: string, now: number = Date.now()): string => {
  if (!usableLinkSecret(secret)) throw new Error("no usable secret to sign the address token with")
  return signPayload(
    { ...payload, purpose: ADDRESS_TOKEN_PURPOSE, exp: now + ADDRESS_TOKEN_DAYS * 24 * 60 * 60_000 },
    secret,
    ADDRESS_TOKEN_KEY_INFO
  )
}

/** The payload of a valid, unexpired token, or `null`. Never throws. */
export const verifyAddressToken = (token: unknown, secret: string, now: number = Date.now()): AddressTokenPayload | null => {
  const data = openSigned(token, secret, ADDRESS_TOKEN_KEY_INFO)
  if (
    !data ||
    data.purpose !== ADDRESS_TOKEN_PURPOSE ||
    typeof data.exp !== "number" ||
    data.exp < now ||
    typeof data.customerId !== "string" ||
    typeof data.email !== "string"
  )
    return null
  return { customerId: data.customerId, email: data.email }
}
