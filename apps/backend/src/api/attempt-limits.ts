import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { paymentLinkConfig } from "../workflows/utils/order-payment/link-config"
import { verifyPaymentLink } from "../workflows/utils/order-payment/link-token"
import { openStaffLink } from "../workflows/utils/staff-cart/token"
import { createRateLimiter, type CountingRateLimiter, type RateLimiter, type Take } from "./store/newsletter-subscriptions/rate-limit"
import { whoIsAsking } from "./who-is-asking"

/**
 * ATTEMPT LIMITS ON THE CUSTOMER SIDE (audit P1/8, 04-biztonsag.md B8). The
 * stock `/auth/customer/emailpass*` and `/store/carts/:id/promotions` routes
 * take any number of tries: password guessing against an account, and
 * discount-code guessing against a cart.
 *
 * WHAT THE KEY IS, AND WHY NOT THE CALLER'S IP (the newsletter route's
 * lesson, helpers.ts): the storefront reaches this backend through server
 * actions, so almost every request arrives from the storefront server's
 * address, and a per-IP limit would be one limit for the whole shop. The key
 * is the thing under attack instead: the e-mail address for sign-in and
 * sign-up, the cart for a code. A direct caller guessing across many accounts
 * is held by its own count (direct-caller-limits.ts).
 *
 * THE PRICE OF A PER-ACCOUNT LIMIT, stated: someone who keeps sending wrong
 * tries for an address can keep that address from signing in for the window.
 * The window is short, the limit counts every try (the route's answer is not
 * known yet), and the alternative is unlimited guessing.
 *
 * THE ALL-ADDRESSES CEILING ONLY WARNS, IT NEVER REFUSES (barracuda, #591
 * review). A shared refusal is a shared lockout: a script sending three hundred
 * wrong sign-ins to invented addresses would stop EVERY customer from signing
 * in for the window, and could keep it up for almost nothing. So crossing the
 * ceiling writes one warning line per window and lets the request through;
 * the per-address limit still holds, and one caller across many addresses is
 * counted by caller: a visitor in the storefront, a direct caller here
 * (direct-caller-limits.ts).
 *
 * A DISCOUNT CODE is counted three ways (card bfd9d55d): per cart, per caller (the customer, or the visitor the storefront
 * forwards), and per source address, on every route that takes a code: creating a cart, updating it and the promotions
 * route. WITHOUT A VISITOR KEY there is no caller of its own (it would be the source), so only the cart and the source count.
 * The source limit is the one shared count that does refuse, unlike the ceilings above: only refused codes stay in it, and it
 * is the outer bound. ONLY A REFUSED TRY STAYS COUNTED: the try is taken before the route runs (so tries sent at
 * once cannot all pass) and given back when the shop accepts the request. The storefront sends codes the shop already knows
 * again (another code removed, the shipping method changed), and those must not use up anyone's room.
 *
 * A SUCCESSFUL sign-in counts as a try too (the count is taken before the
 * route answers), so a customer signing in from many devices in quick
 * succession can reach ten. Rare; if complaints come, this is the reason.
 *
 * IN REDIS WHEN THE BACKEND HAS IT (card d707cf5f, item 5), like the
 * newsletter's: every instance sees one count, and a restart is not a fresh
 * allowance. Without Redis, or when it fails on a try, each process counts in
 * its own memory, which only loosens the limit (`rate-limit.ts`).
 */
const MINUTES = 60 * 1000

export const ATTEMPT_LIMITS = {
  /** Sign-in: ten tries per address in fifteen minutes. */
  signInPerAddress: { max: 10, windowMs: 15 * MINUTES },
  /** Sign-in across all addresses: a warning only (see above). */
  signInOverall: { max: 300, windowMs: 10 * MINUTES },
  /**
   * The ADMIN sign-in (`/auth/user/emailpass`, card 4e13af79): five tries per address in fifteen minutes, half the customer's.
   * An admin account can do everything, and a person signs in to it a few times a day. The OS does NOT sign in here: it holds a
   * secret API key (acropora-os medusa-admin.client.ts), so this limit cannot lock the OS out. Counted apart from the customer
   * sign-in: a customer's tries must not use up an admin address's allowance, nor the reverse.
   */
  adminSignInPerAddress: { max: 5, windowMs: 15 * MINUTES },
  adminSignInOverall: { max: 100, windowMs: 10 * MINUTES },
  /**
   * The admin password-reset REQUEST (`/auth/user/emailpass/reset-password`, card 4e13af79): each try mails the admin a reset
   * link, so a flood is mail into one inbox and a stream of valid tokens. Three per address in fifteen minutes. The body names the
   * address as `identifier`, not `email`.
   */
  adminResetPerAddress: { max: 3, windowMs: 15 * MINUTES },
  /**
   * The CUSTOMER's password-reset REQUEST (`/auth/customer/emailpass/reset-password`, card 7bfca4eb): each try can mail a reset link to
   * one inbox (and a stream of valid tokens), so the same three per address in fifteen minutes as the admin's. Counted apart from the
   * admin's and from the sign-in: a person who forgot a password must not use up the sign-in allowance, nor the reverse. The body
   * names the address as `identifier`. The refusal is the same 429 whether or not the address has an account: the count is by address.
   */
  customerResetPerAddress: { max: 3, windowMs: 15 * MINUTES },
  /** Sign-up: five per address in fifteen minutes. */
  signUpPerAddress: { max: 5, windowMs: 15 * MINUTES },
  signUpOverall: { max: 100, windowMs: 10 * MINUTES },
  /** A discount code on a cart: ten refused tries in ten minutes. */
  promotionsPerCart: { max: 10, windowMs: 10 * MINUTES },
  /** ...by one customer or visitor, over all their carts. */
  promotionsPerCaller: { max: 20, windowMs: 10 * MINUTES },
  /** ...from one source address. */
  promotionsPerSource: { max: 1000, windowMs: 10 * MINUTES },
  /**
   * The card-refused report (`/store/carts/:id/payment-failed`, card cdb171a9): every report can cost a Stripe read and a mail, so five per CART in
   * fifteen minutes (a customer who tries three cards fits; the mail itself goes once per Stripe-recorded attempt anyway).
   */
  paymentFailedPerCart: { max: 5, windowMs: 15 * MINUTES },
  /** The password change: five tries per account in fifteen minutes. */
  passwordChangePerAccount: { max: 5, windowMs: 15 * MINUTES },
  /**
   * The guest order lookup (V1.1): the e-mail address is the second factor, so it is counted per
   * ADDRESS (guessing order numbers for one address) AND per ORDER NUMBER (guessing addresses for
   * one order). Eight tries per address and fifteen per order number in fifteen minutes.
   */
  guestOrderPerAddress: { max: 8, windowMs: 15 * MINUTES },
  guestOrderPerOrderNumber: { max: 15, windowMs: 15 * MINUTES },
  /**
   * The problem report (V1.2): a photo upload and the report are several calls for one filing (up to five photos
   * and the report), so the window is wider than the lookup's and counted apart from it (one customer's lookup
   * must not use up the report's tries, nor the reverse). Thirty per address and forty per order number.
   */
  guestProblemPerAddress: { max: 30, windowMs: 15 * MINUTES },
  guestProblemPerOrderNumber: { max: 40, windowMs: 15 * MINUTES },
  /**
   * The invoice link (V1.1): a click per order of the cart and per retry, counted apart from the lookup and the report.
   * Thirty per address and forty per order number in fifteen minutes.
   */
  guestWithdrawalPerAddress: { max: 30, windowMs: 15 * MINUTES },
  guestWithdrawalPerOrderNumber: { max: 40, windowMs: 15 * MINUTES },
  /** The invoice download has a tighter allowance than the other guest routes. */
  guestInvoicePerAddress: { max: 10, windowMs: 15 * MINUTES },
  guestInvoicePerOrderNumber: { max: 15, windowMs: 15 * MINUTES },
  /**
   * ALL THE GUEST ORDER ROUTES TOGETHER, per e-mail address, next to each route's own count. Every call counts. One filing
   * with five photos is six calls, so thirty leaves a customer plenty.
   */
  guestRoutesPerAddress: { max: 30, windowMs: 15 * MINUTES },
  /**
   * UNSUCCESSFUL LOOKUPS, per e-mail address, over all the guest order routes together: ten in any twenty-four hours, then the
   * guest routes are closed for that address. Only an answer of "no such order" stays counted; a successful call neither
   * counts nor resets it.
   */
  guestUnsuccessfulPerAddress: { max: 10, windowMs: 24 * 60 * MINUTES },
  /**
   * The payment link (`/store/order-payment/:token`, B56, 2026-12-06), counted per ORDER of a token this server signed (see
   * `paymentLinkKeyOf`). The page reads the summary (`read`), starts the Stripe session (`session`) and completes the payment
   * (`complete`): three counts apart, so a customer who reloads the page does not use up the allowance of the payment itself. The
   * session and the completion are the calls that cost something (a Stripe payment, a capture), hence fifteen in fifteen minutes;
   * a page view and a few retries fit well inside. The read is wider: the storefront reads it on every visit of the page.
   */
  paymentLinkReadPerOrder: { max: 60, windowMs: 15 * MINUTES },
  paymentLinkSessionPerOrder: { max: 15, windowMs: 15 * MINUTES },
  paymentLinkCompletePerOrder: { max: 15, windowMs: 15 * MINUTES },
  /**
   * The telephone-order link (`/store/staff-cart-link`), counted per CART of a token this server sealed (`staffLinkKeyOf`),
   * with the payment link's numbers. The wrong answers have a count of their own on the cart (`STAFF_LINK_MAX_WRONG`).
   */
  staffCartLinkViewPerCart: { max: 60, windowMs: 15 * MINUTES },
  staffCartLinkOpenPerCart: { max: 15, windowMs: 15 * MINUTES },
} as const

export const TOO_MANY_ATTEMPTS = {
  type: "too_many_requests",
  message: "Too many attempts, try again in a few minutes.",
} as const

/** What a closed guest route answers: the same on every route, and silent about what did not match. */
export const GUEST_ROUTES_CLOSED = {
  type: "too_many_requests",
  message:
    "Too many unsuccessful attempts, please try again later. A withdrawal or a problem can also be reported by e-mail (webshop@acropora.hu) or by phone.",
} as const

/** The address a body names, as a key: trimmed, lower case, bounded. */
export const addressKeyOf = (body: unknown): string | null => {
  const email = (body as { email?: unknown } | undefined)?.email
  if (typeof email !== "string") return null
  const key = email.trim().toLowerCase()
  return key && key.length <= 254 ? key : null
}

/** The address a reset request names (`identifier`), as a key: trimmed, lower case, bounded. */
export const identifierKeyOf = (body: unknown): string | null => {
  const identifier = (body as { identifier?: unknown } | undefined)?.identifier
  if (typeof identifier !== "string") return null
  const key = identifier.trim().toLowerCase()
  return key && key.length <= 254 ? key : null
}

const warned = new Map<string, number>()

/** One warning line per ceiling per ten minutes, however many tries cross it. */
const warnOncePerWindow = (req: MedusaRequest, what: string, now: number = Date.now()) => {
  const last = warned.get(what)
  if (last !== undefined && now - last < 10 * MINUTES) return
  warned.set(what, now)
  try {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).warn(
      `Attempt ceiling crossed: ${what}. Not refused (a shared refusal would lock every customer out); the per-address limit still holds. A spray across many addresses is the proxy's to limit.`
    )
  } catch {
    // no logger: nothing to write, the request still goes through
  }
}

/** A middleware that counts a try against `keyOf(req)` and, above the limit, answers 429. */
export const limitAttempts =
  (opts: {
    perKey: RateLimiter
    /** Counts every try; crossing it logs a warning, it never refuses. */
    overallWarn?: { limiter: RateLimiter; what: string }
    keyOf: (req: MedusaRequest) => string | null
  }) =>
  async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const key = opts.keyOf(req)
    // No key means no address or cart to count against: the route's own
    // validation answers that request.
    if (key === null) {
      next()
      return
    }
    // The all-addresses ceiling warns once per window and lets the try through
    if (opts.overallWarn && !(await opts.overallWarn.limiter.allow("all"))) {
      warnOncePerWindow(req, opts.overallWarn.what)
    }
    if (!(await opts.perKey.allow(key))) {
      res.status(429).json(TOO_MANY_ATTEMPTS)
      return
    }
    next()
  }

/** A named limit: the name keys its shared count (`acr:rate-limit:<name>:...` in Redis). */
const limiter = (name: keyof typeof ATTEMPT_LIMITS) => createRateLimiter({ name, ...ATTEMPT_LIMITS[name] })

export const signInAttempts = limitAttempts({
  perKey: limiter("signInPerAddress"),
  overallWarn: { limiter: limiter("signInOverall"), what: "sign-in across all addresses" },
  keyOf: (req) => addressKeyOf(req.body),
})

export const adminSignInAttempts = limitAttempts({
  perKey: limiter("adminSignInPerAddress"),
  overallWarn: { limiter: limiter("adminSignInOverall"), what: "admin sign-in across all addresses" },
  keyOf: (req) => addressKeyOf(req.body),
})

export const adminResetAttempts = limitAttempts({
  perKey: limiter("adminResetPerAddress"),
  keyOf: (req) => identifierKeyOf(req.body),
})

export const customerResetAttempts = limitAttempts({
  perKey: limiter("customerResetPerAddress"),
  keyOf: (req) => identifierKeyOf(req.body),
})

export const signUpAttempts = limitAttempts({
  perKey: limiter("signUpPerAddress"),
  overallWarn: { limiter: limiter("signUpOverall"), what: "sign-up across all addresses" },
  keyOf: (req) => addressKeyOf(req.body),
})

const promotionLimits = {
  cart: limiter("promotionsPerCart"),
  caller: limiter("promotionsPerCaller"),
  source: limiter("promotionsPerSource"),
}

const counted = new WeakSet<object>()

/**
 * A try is a request that names at least one code; removing the last one is not. Refused at the first limit that is full, and
 * what the other limits had taken for it is given back, so one caller past their own does not spend the source's.
 */
export const promotionAttempts = async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const codes = (req.body as { promo_codes?: unknown } | undefined)?.promo_codes
  // a request the router hands over twice (a shorter path matched too) is one try
  if (!Array.isArray(codes) || codes.length === 0 || counted.has(req)) {
    next()
    return
  }
  counted.add(req)
  const { caller, source } = whoIsAsking(req as Parameters<typeof whoIsAsking>[0])
  const cart = typeof req.params?.id === "string" && req.params.id ? req.params.id : null
  const counts = [
    [promotionLimits.cart, cart],
    // the same as the source when no visitor key came: then one shared key would count every guest together
    [promotionLimits.caller, caller === source ? null : caller],
    [promotionLimits.source, source],
  ] as const
  const taken: Take[] = []
  const giveBack = () => Promise.all(taken.map((take) => take.giveBack()))
  for (const [limit, key] of counts) {
    if (key === null) continue
    const take = await limit.take(key)
    if (!take.allowed) {
      await giveBack()
      res.status(429).json(TOO_MANY_ATTEMPTS)
      return
    }
    taken.push(take)
  }
  res.once("finish", () => {
    if (res.statusCode < 400) void giveBack()
  })
  next()
}

export const paymentFailedAttempts = limitAttempts({
  perKey: limiter("paymentFailedPerCart"),
  keyOf: (req) => (typeof req.params?.id === "string" && req.params.id ? req.params.id : null),
})

/** The password change counts inside the route, where the account is known. */
export const passwordChangeAttempts = limiter("passwordChangePerAccount")

/** The order number a body names, as a key: digits only, bounded (`#1042` and `1042` are one key). */
export const orderNumberKeyOf = (body: unknown): string | null => {
  const value = (body as { order_number?: unknown } | undefined)?.order_number
  if (typeof value !== "string") return null
  const key = value.trim().replace(/^#/, "")
  return /^\d{1,10}$/.test(key) ? String(Number(key)) : null
}

/**
 * The count of unsuccessful lookups. The try is taken before the route runs (so calls sent at once cannot all pass) and
 * given back unless the route answers 404, which on these routes only means that the order number and the address do not
 * open an order. The signed-in customer's own routes are elsewhere and are not counted.
 */
export const limitUnsuccessfulLookups =
  (perKey: CountingRateLimiter) => async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const key = addressKeyOf(req.body)
    if (key === null) {
      next()
      return
    }
    const take = await perKey.take(key)
    if (!take.allowed) {
      res.status(429).json(GUEST_ROUTES_CLOSED)
      return
    }
    res.once("finish", () => {
      if (res.statusCode !== 404) {
        void take.giveBack()
        return
      }
      if (take.left > 0) return
      // no address in the line: only the fact, so that closing a customer's page on purpose can be seen
      try {
        req.scope
          .resolve(ContainerRegistrationKeys.LOGGER)
          .warn("[guest-orders] an e-mail address reached its daily count of unsuccessful lookups: the guest routes are closed for it")
      } catch {
        // no logger: nothing to write
      }
    })
    next()
  }

export const guestUnsuccessfulLookups = limitUnsuccessfulLookups(limiter("guestUnsuccessfulPerAddress"))

/** One count for the guest order routes together; each route has it after its own two. */
export const guestRoutesAddressAttempts = limitAttempts({
  perKey: limiter("guestRoutesPerAddress"),
  keyOf: (req) => addressKeyOf(req.body),
})

export const guestOrderAddressAttempts = limitAttempts({
  perKey: limiter("guestOrderPerAddress"),
  keyOf: (req) => addressKeyOf(req.body),
})

export const guestOrderNumberAttempts = limitAttempts({
  perKey: limiter("guestOrderPerOrderNumber"),
  keyOf: (req) => orderNumberKeyOf(req.body),
})

export const guestProblemAddressAttempts = limitAttempts({
  perKey: limiter("guestProblemPerAddress"),
  keyOf: (req) => addressKeyOf(req.body),
})

export const guestProblemNumberAttempts = limitAttempts({
  perKey: limiter("guestProblemPerOrderNumber"),
  keyOf: (req) => orderNumberKeyOf(req.body),
})

export const guestWithdrawalAddressAttempts = limitAttempts({
  perKey: limiter("guestWithdrawalPerAddress"),
  keyOf: (req) => addressKeyOf(req.body),
})

export const guestWithdrawalNumberAttempts = limitAttempts({
  perKey: limiter("guestWithdrawalPerOrderNumber"),
  keyOf: (req) => orderNumberKeyOf(req.body),
})

export const guestInvoiceAddressAttempts = limitAttempts({
  perKey: limiter("guestInvoicePerAddress"),
  keyOf: (req) => addressKeyOf(req.body),
})

export const guestInvoiceNumberAttempts = limitAttempts({
  perKey: limiter("guestInvoicePerOrderNumber"),
  keyOf: (req) => orderNumberKeyOf(req.body),
})

/**
 * The key of a payment link call: the ORDER the token names, but ONLY for a token this server signed. A token that fails the
 * signature gives no key, the limit lets it through, and the route answers 404 as before: a flood of forged tokens therefore
 * neither fills the count store with one key each, nor uses up the allowance of a real order (the webshop invoice download
 * counts the same way). Signing is HMAC-SHA256 with a server secret, so a token cannot be guessed; the limit is for the one that
 * is real: a link in a mail that gets hammered or replayed. Without the secret configured nothing verifies, and nothing is counted
 * (the route refuses such a call itself).
 */
export const paymentLinkKeyOf = (req: MedusaRequest, env: NodeJS.ProcessEnv = process.env): string | null => {
  const token = req.params?.token
  if (typeof token !== "string" || !token || token.length > 2000) return null
  const config = paymentLinkConfig(env)
  if (!config) return null
  const payload = verifyPaymentLink(token, config.secret)
  return payload ? payload.order_id : null
}

export const paymentLinkReadAttempts = limitAttempts({
  perKey: limiter("paymentLinkReadPerOrder"),
  keyOf: (req) => paymentLinkKeyOf(req),
})

export const paymentLinkSessionAttempts = limitAttempts({
  perKey: limiter("paymentLinkSessionPerOrder"),
  keyOf: (req) => paymentLinkKeyOf(req),
})

export const paymentLinkCompleteAttempts = limitAttempts({
  perKey: limiter("paymentLinkCompletePerOrder"),
  keyOf: (req) => paymentLinkKeyOf(req),
})

/** The cart the body's token names; a token this server did not seal gives no key (as `paymentLinkKeyOf`). */
export const staffLinkKeyOf = (req: MedusaRequest, env: NodeJS.ProcessEnv = process.env): string | null => {
  const token = (req.body as { token?: unknown } | undefined)?.token
  if (typeof token !== "string" || !token || token.length > 600) return null
  const config = paymentLinkConfig(env)
  if (!config) return null
  return openStaffLink(token, config.secret)?.cart_id ?? null
}

export const staffCartLinkViewAttempts = limitAttempts({
  perKey: limiter("staffCartLinkViewPerCart"),
  keyOf: (req) => staffLinkKeyOf(req),
})

export const staffCartLinkOpenAttempts = limitAttempts({
  perKey: limiter("staffCartLinkOpenPerCart"),
  keyOf: (req) => staffLinkKeyOf(req),
})
