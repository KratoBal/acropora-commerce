import {
  PaymentRole,
  allowedPaymentRolesFor,
} from "./payment-eligibility"
import { ShippingOptionRole } from "./shipping-eligibility"
import { buildShippingOptionRoleMap } from "./shipping-option-roles"
import {
  AllowedPaymentProvider,
  allowedPaymentProvidersFor,
  buildProviderRoleMap,
  resolvePaymentRole,
} from "./payment-providers"
import {
  getCashOnDeliveryFee,
  resolveCashOnDeliveryFeeAmount,
} from "./cod-fee"
import { COMMERCE_SETTINGS_MODULE } from "../../modules/commerce-settings"
import { loadShippingRolePayments } from "./shipping-payment-rules"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { cartHasGiftCardPurchase } from "./gift-card-purchase"

export type CartPaymentContext = {
  shipping_roles: ShippingOptionRole[]
  allowed_payment_roles: PaymentRole[]
  /**
   * The same answer as `allowed_payment_roles`, in the only currency a
   * storefront can act on: provider ids. A role it cannot resolve to a
   * provider is not an answer it can render.
   */
  allowed_payment_providers: AllowedPaymentProvider[]
  selected_payment_role: PaymentRole | null
  cash_on_delivery_fee: number
}

/**
 * Nullable entries everywhere, because Medusa's generated Query types return
 * `Maybe<T>[]`. Accepting that shape here means no caller has to cast, and the
 * functions below drop the nulls once.
 */
export type CartForPayment = {
  id?: string
  /** `data` when the caller has it (the chosen pickup point); otherwise it is read by the cart's id. */
  shipping_methods?:
    | ({ id?: string | null; shipping_option_id?: string | null; data?: unknown } | null)[]
    | null
  payment_collection?: {
    payment_sessions?: ({ provider_id?: string | null } | null)[] | null
  } | null
  /** When the caller has the lines with their metadata; otherwise they are read by the cart's id. */
  items?: ({ metadata?: Record<string, unknown> | null } | null)[] | null
}

/**
 * A GIFT-CARD CART IS PAID BY CARD ONLY (card fc2b3d19; Balázs: "kizárólag bankkártyával"), whatever shipping it has (it has none: the
 * line is not shipped). The lines are read when the caller did not bring their metadata, so every caller (the offer, the placement check,
 * the fee state) answers the same.
 */
const isGiftCardPurchaseCart = async (
  cart: CartForPayment,
  container: { resolve: (key: string) => any }
): Promise<boolean> => {
  const brought = cart?.items
  if (brought && brought.every((item) => !item || item.metadata !== undefined)) {
    return cartHasGiftCardPurchase(brought as never)
  }
  if (!cart?.id) return false
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    filters: { id: cart.id },
    fields: ["id", "items.metadata"],
  })
  return cartHasGiftCardPurchase((data?.[0]?.items ?? []) as never)
}

/**
 * CASH ON DELIVERY ONLY WHERE THE CHOSEN POINT TAKES MONEY (acrobot 85288, 2026-12-28). GLS says per point what it accepts (`acceptsCash`,
 * `acceptsCard`); a point with neither cannot collect, so the parcel could not be paid there. A point with no `features` list says nothing
 * and changes nothing. Measured the same day: of 67 parcel shops 46 take both, 19 only card, 2 only cash; the lockers take card only.
 */
export const pointCannotCollect = (methodData: unknown): boolean => {
  const features = (methodData as { gls_pickup_point?: { features?: unknown } } | null | undefined)?.gls_pickup_point?.features
  if (!Array.isArray(features)) return false
  return !features.includes("acceptsCash") && !features.includes("acceptsCard")
}

const chosenPointCannotCollect = async (
  cart: CartForPayment,
  container: { resolve: (key: string) => any }
): Promise<boolean> => {
  let methods = cart?.shipping_methods ?? []
  if (methods.some((method) => method && method.data === undefined) && cart?.id) {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "cart",
      filters: { id: cart.id },
      fields: ["id", "shipping_methods.data"],
    })
    methods = (data?.[0]?.shipping_methods ?? []) as typeof methods
  }
  return methods.some((method) => pointCannotCollect(method?.data))
}

/**
 * Turns the selected shipping options into shipping roles.
 *
 * An option that is not in the role table yields no role. That is not an error:
 * the demo options shipped with the Medusa starter are deliberately outside the
 * Acropora logic. It does mean an unknown option offers no payment method,
 * which fails closed.
 */
export const resolveShippingRoles = (
  cart: CartForPayment,
  roleMap: Map<string, ShippingOptionRole>
): ShippingOptionRole[] => {
  const roles = (cart?.shipping_methods ?? [])
    .map((method) => method?.shipping_option_id)
    .filter((id): id is string => typeof id === "string" && id.length > 0)
    .map((id) => roleMap.get(id))
    .filter((role): role is ShippingOptionRole => !!role)

  return Array.from(new Set(roles))
}

/**
 * The selected payment method, taken from the payment sessions on the cart.
 *
 * More than one distinct role among the sessions means the selection is
 * ambiguous, and an ambiguous selection must not trigger a fee, so it resolves
 * to nothing.
 */
export const resolveSelectedPaymentRole = (
  cart: CartForPayment,
  providerRoles: Map<string, PaymentRole>
): PaymentRole | null => {
  const roles = Array.from(
    new Set(
      (cart?.payment_collection?.payment_sessions ?? [])
        .map((session) => resolvePaymentRole(session?.provider_id, providerRoles))
        .filter((role): role is PaymentRole => !!role)
    )
  )

  return roles.length === 1 ? roles[0] : null
}

/**
 * The one place that answers "what may this cart pay with, and how large would
 * the cash-on-delivery fee be".
 *
 * The fee is reported, not applied: the cart hook that used to write it on as a
 * negative discount was removed. Today the only caller is the store
 * payment-options route.
 */
export const resolveCartPaymentContext = async (
  cart: CartForPayment,
  container: { resolve: (key: string) => any },
  env: NodeJS.ProcessEnv = process.env
): Promise<CartPaymentContext> => {
  const shipping_roles = resolveShippingRoles(
    cart,
    buildShippingOptionRoleMap(env)
  )
  const commerceSettings = container.resolve(COMMERCE_SETTINGS_MODULE)
  // the matrix from the table (card e0e2378b): the Admin's order and pairs; a gift-card cart is card only (fc2b3d19)
  const offered: PaymentRole[] = (await isGiftCardPurchaseCart(cart, container))
    ? ["ONLINE_CARD"]
    : shipping_roles.length
      ? allowedPaymentRolesFor(
          shipping_roles,
          await loadShippingRolePayments(commerceSettings)
        )
      : []
  // read only when cash on delivery is on the table at all
  const allowed_payment_roles =
    offered.includes("COD") && (await chosenPointCannotCollect(cart, container))
      ? offered.filter((role) => role !== "COD")
      : offered
  const providerRoles = buildProviderRoleMap(env)
  const allowed_payment_providers = allowedPaymentProvidersFor(
    allowed_payment_roles,
    providerRoles
  )
  const selected_payment_role = resolveSelectedPaymentRole(cart, providerRoles)

  // Only read the setting when it can actually matter.
  const feeHuf =
    selected_payment_role === "COD" && allowed_payment_roles.includes("COD")
      ? await getCashOnDeliveryFee(commerceSettings)
      : 0

  return {
    shipping_roles,
    allowed_payment_roles,
    allowed_payment_providers,
    selected_payment_role,
    cash_on_delivery_fee: resolveCashOnDeliveryFeeAmount({
      selectedPaymentRole: selected_payment_role,
      allowedPaymentRoles: allowed_payment_roles,
      feeHuf,
    }),
  }
}
