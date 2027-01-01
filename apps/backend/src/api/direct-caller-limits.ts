import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { TOO_MANY_ATTEMPTS } from "./attempt-limits"
import { callerKeyOf } from "./caller-address"
import { createRateLimiter, type CountingRateLimiter } from "./store/newsletter-subscriptions/rate-limit"
import { storefrontCallSigned } from "./storefront-call"

/**
 * WHO KNOCKS AT THE PASSWORD DOORS, COUNTED BY CALLER. The storefront's server makes every visitor's sign-in, sign-up and reset request, so
 * here they all arrive from one address: the storefront counts its visitors itself (`lib/data/belepesi-korlat.ts`) and signs its call.
 * Whoever calls WITHOUT the signature is counted here, by its own address, in one allowance for all of these doors. A sign-in that
 * succeeds gives its try back (`givesBack`): only what failed is counted.
 *
 * A LIMIT, NOT A REFUSAL: our own trials call these doors directly.
 *
 * A MISTAKE IN THE SECRET MUST SHOW AT ONCE, not when everybody is refused: without the secret nobody can be told apart, so nothing is
 * counted and an error line says so; a signature that does not match says so at the first such call. So does an address that cannot be
 * counted: a proxy that passes its own gateway's address for everybody would switch the limits off in silence. One line of each in ten minutes, with
 * no address in it.
 */
const MINUTES = 60 * 1000

/** The numbers of the unsigned callers, in one place. The visitors' own stand in the storefront (`BELEPESI_KORLAT`). */
export const DIRECT_CALLER_LIMITS = {
  short: { max: 30, windowMs: 15 * MINUTES },
  day: { max: 100, windowMs: 24 * 60 * MINUTES },
} as const

export const CUSTOMER_DOOR_HEADER = "x-acropora-customer-door"
export const CUSTOMER_DOOR_LABEL = "domain:acropora-customer-door:v1"

const saidAt = new Map<string, number>()
const sayOnce = (req: MedusaRequest, message: string, now: number) => {
  if (now - (saidAt.get(message) ?? -Infinity) < 10 * MINUTES) return
  saidAt.set(message, now)
  try {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).error(message)
  } catch {
    // no logger: nothing to write, the request still goes through
  }
}

type Limits = { short: CountingRateLimiter; day: CountingRateLimiter }

export const limitDirectCallers =
  (limits: Limits, opts: { givesBack: boolean }, env: NodeJS.ProcessEnv = process.env) =>
  async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const now = Date.now()
    const secret = env.STOREFRONT_REVALIDATE_SECRET?.trim()
    if (!secret) {
      sayOnce(req, "[customer-door] STOREFRONT_REVALIDATE_SECRET is not set: callers cannot be told apart, their tries are not counted by caller", now)
      return next()
    }
    const header = req.headers?.[CUSTOMER_DOOR_HEADER]
    if (storefrontCallSigned(CUSTOMER_DOOR_LABEL, header, secret, now)) return next()
    if (header !== undefined)
      sayOnce(req, "[customer-door] a call came with a signature that does not match: if it is the storefront's, its secret or its clock differs from the backend's", now)
    const caller = callerKeyOf(req.headers?.["x-real-ip"])
    if (!caller) {
      sayOnce(req, "[customer-door] a direct caller's address cannot be counted (x-real-ip is missing or private): if the proxy sends it so for everybody, no direct caller is limited", now)
      return next()
    }

    const short = await limits.short.take(caller)
    const day = short.allowed ? await limits.day.take(caller) : null
    if (!day?.allowed) {
      res.status(429).json(TOO_MANY_ATTEMPTS)
      return
    }
    if (opts.givesBack)
      res.once("finish", () => {
        if (res.statusCode < 300) void Promise.all([short.giveBack(), day.giveBack()])
      })
    next()
  }

const shared: Limits = {
  short: createRateLimiter({ name: "directCallerShort", ...DIRECT_CALLER_LIMITS.short }),
  day: createRateLimiter({ name: "directCallerDay", ...DIRECT_CALLER_LIMITS.day }),
}

// the guest order routes have an allowance of their own: a customer's page must not use up their sign-in tries
const guest: Limits = {
  short: createRateLimiter({ name: "directGuestShort", ...DIRECT_CALLER_LIMITS.short }),
  day: createRateLimiter({ name: "directGuestDay", ...DIRECT_CALLER_LIMITS.day }),
}

export const limitDirectGuest = limitDirectCallers(guest, { givesBack: false })
export const limitDirectSignIn = limitDirectCallers(shared, { givesBack: true })
export const limitDirectCaller = limitDirectCallers(shared, { givesBack: false })
