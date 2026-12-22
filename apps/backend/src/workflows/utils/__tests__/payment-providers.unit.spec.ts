import {
  allowedPaymentProvidersFor,
  buildProviderRoleMap,
  mixedCartOffersCard,
  onlineCardProviderIds,
  paymentRolesWithProvider,
  providersForMixedCart,
} from "../payment-providers"
import { allowedPaymentRolesFor, type PaymentRole } from "../payment-eligibility"
import {
  SHIPPING_PAYMENT_RULE_SEED,
  toShippingRolePayments,
} from "../shipping-payment-rules"

/** The matrix the table starts with (the migration that took over from the code matrix inserted these rows). */
const SEED_MATRIX = toShippingRolePayments(SHIPPING_PAYMENT_RULE_SEED)

/**
 * The environment of an installation without STRIPE_API_KEY: cash on delivery
 * and the built-in provider are mapped, online card is not.
 */
const ELES_KORNYEZET = {
  ACROPORA_PP_COD: "pp_acropora_cod",
  ACROPORA_PP_PAY_AT_STORE: "pp_system_default",
} as NodeJS.ProcessEnv

describe("which providers a cart may pay with", () => {
  it("a heavy delivery offers cash on delivery, and nothing else that is mapped", () => {
    const roles = allowedPaymentRolesFor(["GLS_HEAVY"], SEED_MATRIX)

    expect(roles).toEqual(["ONLINE_CARD", "COD", "BANK_TRANSFER"])
    expect(
      allowedPaymentProvidersFor(roles, buildProviderRoleMap(ELES_KORNYEZET))
    ).toEqual([{ id: "pp_acropora_cod", role: "COD" }])
  })

  /**
   * THE OTHER HALF OF THE SAME MEASUREMENT, and the reason this test file
   * exists: without it, an implementation that returns every mapped provider
   * would pass the assertion above, because the live map happens to hold the
   * cash-on-delivery provider.
   */
  it("store pickup offers paying in the shop, and NOT cash on delivery", () => {
    const roles = allowedPaymentRolesFor(["PICKUP"], SEED_MATRIX)

    expect(roles).toEqual(["ONLINE_CARD", "PAY_AT_STORE", "BANK_TRANSFER"])
    expect(
      allowedPaymentProvidersFor(roles, buildProviderRoleMap(ELES_KORNYEZET))
    ).toEqual([{ id: "pp_system_default", role: "PAY_AT_STORE" }])
  })

  /*
    PREPAYMENT BY BANK TRANSFER (bb3a6bd5) is its own provider: once it is
    mapped, it is offered next to the others, and it never takes the system
    provider's place (pay-at-store keeps that, an id belongs to one role).
  */
  it("a mapped transfer provider is offered beside the others, and pay-at-store keeps the system one", () => {
    const env = {
      ...ELES_KORNYEZET,
      ACROPORA_PP_BANK_TRANSFER: "pp_acropora_transfer",
    } as NodeJS.ProcessEnv
    const map = buildProviderRoleMap(env)
    expect(
      allowedPaymentProvidersFor(allowedPaymentRolesFor(["PICKUP"], SEED_MATRIX), map)
    ).toEqual([
      { id: "pp_system_default", role: "PAY_AT_STORE" },
      { id: "pp_acropora_transfer", role: "BANK_TRANSFER" },
    ])
    expect(
      allowedPaymentProvidersFor(allowedPaymentRolesFor(["FOXPOST"], SEED_MATRIX), map)
    ).toEqual([
      { id: "pp_acropora_cod", role: "COD" },
      { id: "pp_acropora_transfer", role: "BANK_TRANSFER" },
    ])
  })

  it("a cart with no shipping method chosen may pay with nothing", () => {
    expect(
      allowedPaymentProvidersFor(
        allowedPaymentRolesFor([], SEED_MATRIX),
        buildProviderRoleMap(ELES_KORNYEZET)
      )
    ).toEqual([])
  })

  /**
   * An allowed role with no provider is not an error and not a gap to be
   * filled with a guess: it yields nothing. A storefront that renders this
   * empty list shows "there is nothing you can pay with here", which is the
   * truth about a cart whose only allowed role is online card today.
   */
  it("an allowed role with no provider yields no entry", () => {
    const roles = allowedPaymentRolesFor(["GLS_HEAVY"], SEED_MATRIX)

    expect(roles).toContain("ONLINE_CARD")
    expect(allowedPaymentProvidersFor(roles, buildProviderRoleMap({}))).toEqual(
      []
    )
  })

  /**
   * The order is taken from PAYMENT_ROLES, not from the map. An environment
   * variable added later would otherwise move the entries around in the
   * response for no reason a reader could see.
   */
  it("orders the entries by payment role, not by how the map was filled", () => {
    const forditott = new Map(
      Object.entries({
        pp_system_default: "PAY_AT_STORE",
        pp_acropora_cod: "COD",
      })
    ) as Map<string, "PAY_AT_STORE" | "COD">

    expect(
      allowedPaymentProvidersFor(["COD", "PAY_AT_STORE"], forditott)
    ).toEqual([
      { id: "pp_acropora_cod", role: "COD" },
      { id: "pp_system_default", role: "PAY_AT_STORE" },
    ])
  })
})

/**
 * STRIPE, THE ONLY CARD PROVIDER (Balázs 2026-10-05). What must fail: Stripe
 * not offered; a mixed cart offered a card while the Stripe lock is shut, or
 * offered any card provider other than Stripe (the split at completion cannot
 * pay it); the lock open and Stripe still missing.
 */
describe("the card provider", () => {
  const KARTYA = {
    ...ELES_KORNYEZET,
    // listed twice and padded: one id, trimmed
    ACROPORA_PP_ONLINE_CARD: " pp_stripe_stripe , pp_masik_kartya,pp_stripe_stripe ",
  } as NodeJS.ProcessEnv

  it("Stripe is offered, in the listed order", () => {
    expect(onlineCardProviderIds(KARTYA)).toEqual(["pp_stripe_stripe", "pp_masik_kartya"])
    expect(
      allowedPaymentProvidersFor(
        allowedPaymentRolesFor(["PICKUP"], SEED_MATRIX),
        buildProviderRoleMap(KARTYA)
      )
    ).toEqual([
      { id: "pp_stripe_stripe", role: "ONLINE_CARD" },
      { id: "pp_masik_kartya", role: "ONLINE_CARD" },
      { id: "pp_system_default", role: "PAY_AT_STORE" },
    ])
  })

  it("a mixed cart gets Stripe only with the lock open, and never another card", () => {
    const offer = allowedPaymentProvidersFor(
      allowedPaymentRolesFor(["PICKUP"], SEED_MATRIX),
      buildProviderRoleMap(KARTYA)
    )

    expect(providersForMixedCart(offer, true, KARTYA)).toEqual([
      { id: "pp_system_default", role: "PAY_AT_STORE" },
    ])
    expect(
      providersForMixedCart(offer, true, { ...KARTYA, ACROPORA_STRIPE_MIXED_CART: "true" })
    ).toEqual([
      { id: "pp_stripe_stripe", role: "ONLINE_CARD" },
      { id: "pp_system_default", role: "PAY_AT_STORE" },
    ])
    expect(providersForMixedCart(offer, false, KARTYA)).toEqual(offer)
  })
})

/**
 * THE MATRIX THE FIZETES PAGE DRAWS (acrobot 77613). WHAT TURNS THIS RED: a role no provider stands for left on the list (the page promises what the checkout does not offer); a role that
 * HAS a provider dropped; the order of a list changed; a shipping method that loses every role removed instead of left empty; the input matrix mutated.
 */
describe("which roles of the rule table the page may name", () => {
  const MATRIX = {
    PICKUP: ["ONLINE_CARD", "PAY_AT_STORE", "BANK_TRANSFER"],
    GLS_NORMAL: ["ONLINE_CARD", "COD"],
    FOXPOST: ["COD"],
  } as Record<"PICKUP" | "GLS_NORMAL" | "FOXPOST", PaymentRole[]>

  it("keeps the roles a provider stands for, in the table's order", () => {
    const all = buildProviderRoleMap({
      ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe",
      ACROPORA_PP_COD: "pp_acropora_cod",
      ACROPORA_PP_PAY_AT_STORE: "pp_system_default",
      ACROPORA_PP_BANK_TRANSFER: "pp_acropora_transfer",
    } as NodeJS.ProcessEnv)
    expect(paymentRolesWithProvider(MATRIX, all)).toEqual(MATRIX)
  })

  it("drops a role without a provider, leaves an emptied shipping method empty, and does not touch the input", () => {
    const copy = JSON.parse(JSON.stringify(MATRIX))
    const some = buildProviderRoleMap({
      ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe",
      ACROPORA_PP_PAY_AT_STORE: "pp_system_default",
    } as NodeJS.ProcessEnv)
    expect(paymentRolesWithProvider(MATRIX, some)).toEqual({
      PICKUP: ["ONLINE_CARD", "PAY_AT_STORE"],
      GLS_NORMAL: ["ONLINE_CARD"],
      FOXPOST: [],
    })
    expect(MATRIX).toEqual(copy)
    expect(paymentRolesWithProvider(MATRIX, new Map())).toEqual({
      PICKUP: [],
      GLS_NORMAL: [],
      FOXPOST: [],
    })
  })
})

/**
 * DOES THE CHECKOUT OFFER CARD TO A MIXED CART (acrobot 77636)? WHAT TURNS THIS RED: an answer that ignores the mixed-cart switch (true with the switch off); the switch ignored the other way (false with the
 * switch on and Stripe mapped); any other card provider counting (only Stripe pays a mixed cart); an installation with no card provider saying true; a cash-on-delivery-only mapping saying true.
 */
describe("whether a mixed cart is offered the card", () => {
  const STRIPE = { ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe" }
  const env = (extra: Record<string, string>) => extra as NodeJS.ProcessEnv

  it("is true only for Stripe with the mixed-cart switch exactly on", () => {
    const termek = env({ ...STRIPE, ACROPORA_STRIPE_MIXED_CART: "true" })
    expect(mixedCartOffersCard(buildProviderRoleMap(termek), termek)).toBe(true)
    const ki = env({ ...STRIPE })
    expect(mixedCartOffersCard(buildProviderRoleMap(ki), ki)).toBe(false)
    const nem = env({ ...STRIPE, ACROPORA_STRIPE_MIXED_CART: "false" })
    expect(mixedCartOffersCard(buildProviderRoleMap(nem), nem)).toBe(false)
  })

  it("is false for a card provider other than Stripe, for no card provider at all, and for a cash-only mapping", () => {
    const masik = env({ ACROPORA_PP_ONLINE_CARD: "pp_simplepay_simplepay", ACROPORA_STRIPE_MIXED_CART: "true" })
    expect(mixedCartOffersCard(buildProviderRoleMap(masik), masik)).toBe(false)
    const nincs = env({ ACROPORA_STRIPE_MIXED_CART: "true" })
    expect(mixedCartOffersCard(buildProviderRoleMap(nincs), nincs)).toBe(false)
    const utanvet = env({ ACROPORA_PP_COD: "pp_acropora_cod", ACROPORA_STRIPE_MIXED_CART: "true" })
    expect(mixedCartOffersCard(buildProviderRoleMap(utanvet), utanvet)).toBe(false)
  })
})
