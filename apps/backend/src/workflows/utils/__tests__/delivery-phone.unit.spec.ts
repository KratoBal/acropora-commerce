import {
  DELIVERY_PHONE_MISSING_CODE,
  deliveryPhoneMissing,
  isUsablePhone,
  needsDeliveryPhone,
  refusesDeliveryPhone,
} from "../delivery-phone"
import { SHIPPING_OPTION_ROLE_BINDINGS } from "../shipping-option-roles"
import { STRIPE_PROVIDER_ID } from "../stripe-config"

const idOf = (env: string) => SHIPPING_OPTION_ROLE_BINDINGS.find((b) => b.env === env)!.id
const PICKUP = idOf("ACROPORA_SO_PICKUP")
const CARRIERS = [
  "ACROPORA_SO_GLS_HOME",
  "ACROPORA_SO_GLS_POINT",
  "ACROPORA_SO_GLS_HEAVY_HOME",
  "ACROPORA_SO_GLS_HEAVY_POINT",
  "ACROPORA_SO_FOXPOST",
].map(idOf)

const cart = (options: string[], delivery?: string | null, billing?: string | null) => ({
  shipping_address: { phone: delivery },
  billing_address: { phone: billing },
  shipping_methods: options.map((shipping_option_id) => ({ shipping_option_id })),
})

/**
 * MI PIROSÍT: ha egy futáros vagy csomagpontos mód telefonszám nélkül átmenne; ha a bolti átvétel vagy a szállítási mód nélküli (ajándékkártya) kosár számot kérne;
 * ha egy "-" vagy két számjegy számnak számítana; ha a kártyás lezárás megállna (ott a pénz már zárolva lehet).
 */
describe("a phone number for a carrier delivery", () => {
  const env = {} as NodeJS.ProcessEnv

  it("every carrier method needs one; the store pickup and a cart with no method do not", () => {
    for (const option of CARRIERS) expect(needsDeliveryPhone(cart([option]), env)).toBe(true)
    expect(needsDeliveryPhone(cart([PICKUP]), env)).toBe(false)
    expect(needsDeliveryPhone(cart([]), env)).toBe(false)
    // an MPL option has no default id: bound by its variable, it needs a phone like the others
    expect(needsDeliveryPhone(cart(["so_mpl"]), { ACROPORA_SO_MPL_LOCKER: "so_mpl" } as never)).toBe(true)
  })

  it("takes a number with the usual separators, refuses what is not one", () => {
    for (const good of ["+36201234567", "06 20 123 4567", "06-1/234-5678", "(20) 123 4567", "+49 30 901820"]) {
      expect([good, isUsablePhone(good)]).toEqual([good, true])
    }
    for (const bad of ["", "  ", "-", "12", "0620", "12345678", "telefon", "+36 20 abc 4567", "1234567890123456", null, undefined, 36201234567]) {
      expect([bad, isUsablePhone(bad)]).toEqual([bad, false])
    }
  })

  it("reads the delivery phone first, as the OS does, and the billing one only when the delivery one is empty", () => {
    expect(deliveryPhoneMissing(cart(CARRIERS, "+36201234567"), env)).toBe(false)
    expect(deliveryPhoneMissing(cart(CARRIERS, "  ", "+36201234567"), env)).toBe(false)
    expect(deliveryPhoneMissing(cart(CARRIERS, null, null), env)).toBe(true)
    // the OS would give the courier the delivery one, so a good billing number does not repair a bad delivery one
    expect(deliveryPhoneMissing(cart(CARRIERS, "-", "+36201234567"), env)).toBe(true)
  })

  it("refuses the card at its start and every other placing; a card placing passes (the money may be held)", () => {
    const missing = (provider: string) => ({ ...cart(CARRIERS), sessions: [{ provider_id: provider }] })
    expect(refusesDeliveryPhone(missing(STRIPE_PROVIDER_ID), "start_card_payment", env)).toBe(true)
    expect(refusesDeliveryPhone(missing(STRIPE_PROVIDER_ID), "place_order", env)).toBe(false)
    expect(refusesDeliveryPhone(missing("pp_acropora_cod"), "place_order", env)).toBe(true)
    expect(refusesDeliveryPhone({ ...cart(CARRIERS, "+36201234567"), sessions: [] }, "place_order", env)).toBe(false)
    expect(refusesDeliveryPhone(null, "place_order", env)).toBe(false)
    expect(DELIVERY_PHONE_MISSING_CODE).toBe("delivery_phone_missing")
  })
})
