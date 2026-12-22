import { isStripeTestKey } from "../order-payment/refund-measure"
import { isProductionShop, WEBSHOP_SHOP_ENV } from "../webshop-mail-config"

/**
 * WHICH SHOP MAY THE K7 POINT IMPORT WRITE TO (task commerce-k7-eles-kapcsolo; the switchover plan's T3). ONE function for `apply` and
 * `reverse`: the way back must open exactly where the way in did, or the day of a rollback the script would refuse.
 *
 * THE DEFAULT IS THE TEST SHOP, as before: without `confirm_live_shop` only a Stripe TEST key lets a write through.
 *
 * THE LIVE SHOP needs the caller to NAME it (`confirm_live_shop`: the storefront's host name) AND the running backend to be that shop by three
 * independent settings: a live Stripe key, `ACROPORA_SHOP_ENV=production`, and `ACROPORA_STOREFRONT_URL` with the named host. No single one is
 * proof: a live key alone may be left on a copy, a mark alone may be copied with the environment, and a name alone is only what the caller believes.
 *
 * A CONTRADICTION WRITES NOTHING: a test key with `confirm_live_shop` (the caller believes it is the live shop, it is not), and a test key on a
 * shop marked production (the live shop before its live key is set would otherwise pass for the test shop).
 */
export const STOREFRONT_URL_ENV = "ACROPORA_STOREFRONT_URL"

const LIVE_KEY = /^(sk|rk)_live_[A-Za-z0-9]+$/

/** The storefront's host name from an https address, or null (not set, not an address, not https). */
const storefrontHost = (env: NodeJS.ProcessEnv): string | null => {
  try {
    const url = new URL(env[STOREFRONT_URL_ENV]?.trim() ?? "")
    return url.protocol === "https:" ? url.hostname.toLowerCase() : null
  } catch {
    return null
  }
}

const stripeKeyKind = (env: NodeJS.ProcessEnv): "test" | "live" | "other" =>
  isStripeTestKey(env.STRIPE_API_KEY) ? "test" : LIVE_KEY.test(env.STRIPE_API_KEY?.trim() ?? "") ? "live" : "other"

/** What this backend says about itself: printed by every run, so a PLAN already shows whether a write could follow. Never the key itself. */
export const openingShopReadout = (env: NodeJS.ProcessEnv = process.env) => ({
  stripe_key: stripeKeyKind(env),
  production: isProductionShop(env),
  storefront_host: storefrontHost(env),
})

/** Why the write may not run, or null when it may. */
export const openingWriteRefusal = (confirmLiveShop: string | undefined, env: NodeJS.ProcessEnv = process.env): string | null => {
  const shop = openingShopReadout(env)
  if (confirmLiveShop === undefined) {
    if (shop.stripe_key !== "test") return "refused: STRIPE_API_KEY is not a Stripe TEST key, so this is not provably the test shop"
    if (shop.production) return `refused: ${WEBSHOP_SHOP_ENV} is production but STRIPE_API_KEY is a TEST key, so this is not provably the test shop`
    return null
  }
  if (shop.stripe_key !== "live") return "refused: confirm_live_shop is given, but STRIPE_API_KEY is not a Stripe LIVE key, so this is not the live shop"
  if (!shop.production) return `refused: confirm_live_shop is given, but ${WEBSHOP_SHOP_ENV} is not production, so this is not provably the live shop`
  if (shop.storefront_host === null) return `refused: confirm_live_shop is given, but ${STOREFRONT_URL_ENV} is not an https address, so nothing says which shop this is`
  if (shop.storefront_host !== confirmLiveShop) return `refused: confirm_live_shop does not name this shop (${STOREFRONT_URL_ENV} has another host)`
  return null
}
