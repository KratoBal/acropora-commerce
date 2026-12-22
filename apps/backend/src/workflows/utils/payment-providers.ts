import { STRIPE_PROVIDER_ID } from "./stripe-config"
import { PAYMENT_ROLES, PaymentRole } from "./payment-eligibility"

/**
 * Which Medusa payment provider stands for which payment role.
 *
 * Filled from the environment, and an unset role stays unmapped on purpose.
 *
 * Cash on delivery is the Acropora COD provider registered in medusa-config.ts,
 * and its id is a historical constant rather than a choice
 * (CASH_ON_DELIVERY_PROVIDER_ID). Pay-at-store can only be the built-in system
 * provider today. Online card is Stripe, the only card provider (Balázs,
 * 2026-10-05: SimplePay goes), registered when STRIPE_API_KEY is set:
 *
 *   ACROPORA_PP_ONLINE_CARD=pp_stripe_stripe
 *   ACROPORA_PP_COD=pp_acropora_cod
 *   ACROPORA_PP_PAY_AT_STORE=pp_system_default
 *   ACROPORA_PP_BANK_TRANSFER=pp_acropora_transfer
 *
 * Prepayment by bank transfer (card bb3a6bd5) is its own provider
 * (BANK_TRANSFER_PROVIDER_ID), the cash-on-delivery shape: the order is placed
 * with the payment still pending, and it is paid when the transfer arrives.
 * It cannot share the system provider with pay-at-store: an id belongs to one
 * role only, so the two would collide in the map.
 *
 * A variable may name several ids separated by commas, in the offer's order
 * (the first is the default); an id belongs to the first role that names it.
 */
export const PAYMENT_ROLE_PROVIDER_ENV: Record<PaymentRole, string> = {
  ONLINE_CARD: "ACROPORA_PP_ONLINE_CARD",
  COD: "ACROPORA_PP_COD",
  PAY_AT_STORE: "ACROPORA_PP_PAY_AT_STORE",
  BANK_TRANSFER: "ACROPORA_PP_BANK_TRANSFER",
}

/** The ids a variable names: one, or several separated by commas, in order. */
export const providerIdsOf = (value: string | undefined): string[] =>
  Array.from(
    new Set(
      (value ?? "")
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    )
  )

/** The online card providers, in the offer's order (the first is the default). */
export const onlineCardProviderIds = (
  env: NodeJS.ProcessEnv = process.env
): string[] => providerIdsOf(env[PAYMENT_ROLE_PROVIDER_ENV.ONLINE_CARD])

export const buildProviderRoleMap = (
  env: NodeJS.ProcessEnv = process.env
): Map<string, PaymentRole> => {
  const map = new Map<string, PaymentRole>()

  for (const [role, variable] of Object.entries(PAYMENT_ROLE_PROVIDER_ENV)) {
    for (const providerId of providerIdsOf(env[variable])) {
      if (!map.has(providerId)) {
        map.set(providerId, role as PaymentRole)
      }
    }
  }

  return map
}

export type AllowedPaymentProvider = { id: string; role: PaymentRole }

/**
 * The concrete payment providers a cart may use, for the roles it is allowed.
 *
 * WHY THE BACKEND NAMES THE PROVIDERS AND NOT JUST THE ROLES: the storefront
 * has no way to turn a role into a provider id. The mapping lives in this
 * process's environment, and a second copy in the storefront would be a
 * second source of truth for the same decision - the kind that drifts without
 * anything failing, because both halves keep working on their own.
 *
 * A role with no provider yields nothing, and that is the honest answer rather
 * than an omission: without STRIPE_API_KEY, ONLINE_CARD has no registered id. A
 * cart whose only allowed role is unmapped therefore gets an EMPTY list, which
 * is what "there is nothing you can pay with here" looks
 * like. The caller has to render that, not skip it.
 *
 * The order follows PAYMENT_ROLES rather than the map's insertion order, so
 * the response does not change shape when an environment variable is added.
 */
export const allowedPaymentProvidersFor = (
  allowedRoles: PaymentRole[],
  providerRoles: Map<string, PaymentRole>
): AllowedPaymentProvider[] =>
  PAYMENT_ROLES.filter((role) => allowedRoles.includes(role)).flatMap((role) =>
    Array.from(providerRoles.entries())
      .filter(([, mapped]) => mapped === role)
      .map(([id]) => ({ id, role }))
  )

/**
 * THE PAYMENT METHODS A PAGE MAY NAME (Fizetes page, V1 K1, acrobot 77613): the `shipping_payment_rule` table says which role a shipping method MAY use, but the checkout offers a role only
 * when a provider stands for it (`allowedPaymentProvidersFor`: "a role with no provider yields nothing"). A page drawn from the table alone would promise a method the checkout then does
 * not offer (a role whose provider variable, `ACROPORA_PP_<ROLE>`, is unset). THE LIMIT, STATED: the map is built from the environment variables ONLY. A role stays when its variable is filled in; whether the provider is really registered (STRIPE_API_KEY, the region's providers) this does not look at, so with `ACROPORA_PP_ONLINE_CARD` set but no Stripe key the page names the card and the checkout offers it too (and fails at the session start): the page and the checkout err together, they do not drift. Same function, same map: the page and the checkout
 * cannot drift. The order of each list is kept; a shipping method left with no role gets an empty list (the page then names no payment method for it).
 */
export const paymentRolesWithProvider = <K extends string>(
  matrix: Record<K, PaymentRole[]>,
  providerRoles: Map<string, PaymentRole>
): Record<K, PaymentRole[]> => {
  const served = new Set(providerRoles.values())
  return Object.fromEntries(
    Object.entries<PaymentRole[]>(matrix).map(([shippingRole, roles]) => [
      shippingRole,
      roles.filter((role) => served.has(role)),
    ])
  ) as Record<K, PaymentRole[]>
}

/**
 * DOES THE CHECKOUT OFFER CARD TO A MIXED CART (live animal plus shipped goods)? (Fizetes page, V1 K1, acrobot 77636): the page's mixed-cart paragraph says "by card you settle the two orders with ONE
 * payment", which is true only where the card is offered to a mixed cart at all: `providersForMixedCart` keeps ONLINE_CARD for a mixed cart only for Stripe with `ACROPORA_STRIPE_MIXED_CART=true`.
 * This is that same function over the card providers of the provider map, so the page cannot say what the checkout will not offer. Same limit as `paymentRolesWithProvider`: the environment only.
 */
export const mixedCartOffersCard = (
  providerRoles: Map<string, PaymentRole>,
  env: NodeJS.ProcessEnv = process.env
): boolean =>
  providersForMixedCart(
    allowedPaymentProvidersFor(["ONLINE_CARD"], providerRoles),
    true,
    env
  ).some((provider) => provider.role === "ONLINE_CARD")

/**
 * An unmapped provider is NOT treated as any role. Guessing here would mean
 * charging a cash-on-delivery fee to a card payment.
 */
export const resolvePaymentRole = (
  providerId: string | null | undefined,
  providerRoles: Map<string, PaymentRole>
): PaymentRole | null =>
  (providerId && providerRoles.get(providerId)) || null

/**
 * The offer for a cart that will be split: card only where a split can be
 * paid. Stripe pays a mixed cart with one PaymentIntent for both orders
 * (`stripe-start` moves the pickup lines BEFORE the card is confirmed,
 * captured together at Kiszállítás; Balázs 2026-10-01), once its lock is open.
 * Any other card payment would be confirmed on the whole cart first, and the
 * split at completion would re-create the session, discarding it.
 */
export const providersForMixedCart = (
  providers: AllowedPaymentProvider[],
  mixed: boolean,
  env: NodeJS.ProcessEnv = process.env
): AllowedPaymentProvider[] =>
  mixed
    ? providers.filter(
        (provider) =>
          provider.role !== "ONLINE_CARD" ||
          (provider.id === STRIPE_PROVIDER_ID && stripeMixedCartEnabled(env))
      )
    : providers

/**
 * THE LOCK ON STRIPE FOR MIXED CARTS (acrobot 25507: it stays until the new
 * way is complete and tested). Off unless ACROPORA_STRIPE_MIXED_CART is exactly
 * "true": the shared Stripe payment (one intent for both orders) needs the
 * capture at shipment for both, which comes in a later part.
 */
export const stripeMixedCartEnabled = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.ACROPORA_STRIPE_MIXED_CART?.trim() === "true"

/**
 * THE PAYMENT ROLE AN ORDER WAS PLACED WITH: the provider of its live (not canceled) payment, or before any payment, of its first
 * session in a collection that is not canceled, through the role map. Stripe stays the online card even where the environment
 * does not name it. `null` when the order carries no provider the map knows. The mails and the guest order page read the role the
 * same way.
 *
 * A COLLECTION THAT IS NOT CANCELED COMES FIRST (card d31a66a3): an order switched to bank transfer keeps its first, canceled
 * card or cash-on-delivery collection, and its new transfer collection comes after it. When every collection is canceled (a
 * released card hold before its link) the first session of any collection stands, as before. A caller that does not ask for the
 * collection's status reads every collection as before.
 */
export const orderPaymentRoleOf = (
  order: any,
  roles: Map<string, PaymentRole> = buildProviderRoleMap()
): PaymentRole | null => {
  const collections = order?.payment_collections ?? []
  const live = collections
    .flatMap((collection: any) => collection?.payments ?? [])
    .find((payment: any) => payment && !payment.canceled_at)
  const firstSession = (list: any[]) => list.flatMap((collection: any) => collection?.payment_sessions ?? [])[0]?.provider_id
  const provider =
    live?.provider_id ??
    firstSession(collections.filter((collection: any) => collection?.status !== "canceled")) ??
    firstSession(collections)
  if (!provider) return null
  return roles.get(provider) ?? (provider === STRIPE_PROVIDER_ID ? "ONLINE_CARD" : null)
}
