import type { CommerceSettingsService } from "../../../modules/commerce-settings/accessor"
import { getShippingPricingSettings } from "../../../modules/commerce-settings/accessor"
import { getCashOnDeliveryFee } from "../cod-fee"
import { productShippingLines } from "../product-shipping-summary"
import type { ShippingOptionRole } from "../shipping-eligibility"
import { SHOP_CONTACT } from "./shop-contact.generated"

/** What the AI is told of the shop with every question (the AI's `ShopFacts`, acropora-ai-agent `shop-channel.ts`). */
export type ShopFacts = {
  address: string
  phone: string
  email: string
  openingHours: string[]
  shipping?: { name: string; feeHuf: number; freeFromHuf: number | null; note?: string }[]
  notes: string[]
}

const NAMES: Partial<Record<ShippingOptionRole, { name: string; note?: string }>> = {
  GLS_NORMAL: { name: "GLS házhozszállítás vagy csomagpont" },
  GLS_HEAVY: { name: "GLS nehézáru szállítás", note: "Csak nehéz vagy nagy termékre; hogy melyikre, azt a termék lapja mondja meg." },
  FOXPOST: { name: "Foxpost csomagpont" },
  MPL_HOME: { name: "MPL házhozszállítás" },
  MPL_POSTAPONT: { name: "MPL Postapont" },
  MPL_LOCKER: { name: "MPL csomagautomata" },
}

const forints = (amount: number) => `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} Ft`

/**
 * THE SHOP'S OWN FACTS, READ AT EVERY QUESTION. The fees come from the settings and the functions the checkout prices with (`productShippingLines`), so the answer moves
 * with the Admin; the contact data is the storefront footer's, a generated copy. A fee that cannot be read is LEFT OUT: the AI then says it does not know, which is
 * better than a remembered number.
 */
export const shopFacts = async (service: CommerceSettingsService, boundRoles: ReadonlySet<ShippingOptionRole>): Promise<ShopFacts> => {
  const [settings, codFee] = await Promise.all([
    getShippingPricingSettings(service).catch(() => null),
    getCashOnDeliveryFee(service).catch(() => null),
  ])
  const lines = settings
    ? [...productShippingLines("NORMAL", settings, boundRoles), ...productShippingLines("HEAVY", settings, boundRoles)]
    : []
  const shipping = lines.flatMap(({ role, amount_huf, free_from_huf }) => {
    const label = NAMES[role]
    return label ? [{ ...label, feeHuf: amount_huf, freeFromHuf: free_from_huf }] : []
  })
  return {
    address: SHOP_CONTACT.address,
    phone: SHOP_CONTACT.phone,
    email: SHOP_CONTACT.email,
    openingHours: [...SHOP_CONTACT.openingHours],
    ...(shipping.length > 0 ? { shipping } : {}),
    notes: [
      "Bolti átvétel a bolt címén, ingyenes.",
      "Élő állatot (halat, korallt, gerinctelent) nem szállítunk, csak a boltban vehető át.",
      ...(codFee ? [`Utánvétnél a szállítási díjon felül ${forints(codFee)} kezelési díj van.`] : []),
    ],
  }
}
