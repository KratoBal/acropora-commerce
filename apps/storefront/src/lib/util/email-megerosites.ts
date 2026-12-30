/**
 * THE MAILED LINK THAT CONFIRMS THE ACCOUNT'S ADDRESS (task megerositett-cim): the shape of its token, and the cookie that keeps it while a
 * signed-out reader signs in. The backend checks the signature; here only what cannot be one is turned away.
 */
const MEGEROSITO_TOKEN = /^[\w-]{10,1900}\.[\w-]{20,90}$/

export const megerositoToken = (ertek: unknown): string | null =>
  typeof ertek === "string" && MEGEROSITO_TOKEN.test(ertek) ? ertek : null

export const MEGEROSITO_SUTI = "_email_megerosites"
/** Time for a sign-in, a password reset in between included. */
export const MEGEROSITO_SUTI_MP = 60 * 60

export type MegerositesAllapot =
  | { state: "success" }
  | { state: "error"; error: "invalid" | "sign_in" | "failed" }
  | null

export type UjraKuldesAllapot =
  "sent" | "confirmed" | "too_many" | "failed" | null
