import type { IncomingHttpHeaders } from "node:http"

import { signStorefrontCall, storefrontCallSigned } from "../../storefront-call"
import type { RateLimiter } from "./rate-limit"

/**
 * WHO MAY SIGN AN ADDRESS UP (the newsletter and "Szólj, ha jön hasonló"). The storefront's server is the one caller of these two routes, and
 * it limits each visitor (`megosztottKorlat`); the publishable key is public, so it says so with a signature, `<seconds>.<signature>`, made of
 * the secret both apps already hold under a label of its own (`storefront-call.ts`). The storefront makes it in
 * `lib/util/feliratkozas-fejlec.ts`; the two apps cannot import each other, so both specs hold the same recorded value.
 *
 * The count of ALL sign-ups together is a line in the log, not a refusal: the visitors' limits stand in the storefront. Only
 * a backend without the secret (a local run) still refuses at that count, because there it cannot tell who is calling.
 */
export const SIGN_UP_HEADER = "x-acropora-sign-up"
const LABEL = "domain:acropora-sign-up:v1"
export const signSignUp = (secret: string, seconds: number): string => signStorefrontCall(LABEL, secret, seconds)

export type SignUpLimiters = { perAddress: RateLimiter; overall: RateLimiter }
export type SignUpRefusal = { status: 403 | 429; message: string }

const warnedAt = new Map<string, number>()
/** At most one line in ten minutes for each of the two; never an address. */
const warnMany = (what: string, now: number) => {
  if (now - (warnedAt.get(what) ?? 0) < 10 * 60_000) return
  warnedAt.set(what, now)
  console.warn(`[${what}] unusually many sign-ups in ten minutes; none is refused for it`)
}

/** Why this sign-up is not taken, or `null`. */
export const signUpRefusal = async (
  input: { headers?: IncomingHttpHeaders; email: string; what: string },
  limiters: SignUpLimiters,
  env: NodeJS.ProcessEnv = process.env,
  now: number = Date.now()
): Promise<SignUpRefusal | null> => {
  const secret = env.STOREFRONT_REVALIDATE_SECRET?.trim()
  if (secret && !storefrontCallSigned(LABEL, input.headers?.[SIGN_UP_HEADER], secret, now))
    return { status: 403, message: "Sign-ups are taken from the shop's own pages" }
  const tooMany: SignUpRefusal = { status: 429, message: "Too many sign-ups, try again later" }
  if (!(await limiters.perAddress.allow(input.email))) return tooMany
  if (await limiters.overall.allow("all")) return null
  if (!secret) return tooMany
  warnMany(input.what, now)
  return null
}
