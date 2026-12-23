"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import {
  scarcityCountOf,
  variantPriced,
  variantPurchasable,
} from "@modules/products/components/stock-state/availability"
import { useVasarlas } from "@modules/products/components/vasarlas/kontextus"

/**
 * THE STOCK MARK NEXT TO THE PRICE OF THE A v2 PRODUCT PAGE (Balázs 2026-12-13 20:29 UTC "meg kellene jeleniteni, hogy van-e raktaron vagy rendelheto"; the rule is decided, memory 982, Balázs 2026-08-27):
 * stock above zero is "Raktaron" (with the number where the shop's own rule `scarcityCountOf` allows one), no stock but orderable is "Rendelheto" (not a ban), nothing to buy is "Nincs raktaron".
 *
 * It reads the page's own purchase state: the SELECTED variant once the options pick one, and until then the product's variants as a whole (any variant with stock). It decides nothing of its own: the stock numbers are the
 * storefront's inventory data, the "can be bought" rule is `variantPurchasable` (the one the buy button and the structured data use), and the count rule is `scarcityCountOf`.
 * A product the shop does not track (no managed inventory) is never "Raktaron": there is no number to say it from, so it is "Rendelheto".
 * Without a price the shop refuses the cart, so the line says what the button says ("Jelenleg nem rendelheto"), never "Rendelheto" above it.
 */
export default function KeszletJelzo() {
  const t = useTranslate()
  const allapot = useVasarlas()
  if (!allapot) return null
  const { selectedVariant, product, availability } = allapot
  // a sold unique piece already says "Eladva" in the buy box; a second line would only repeat it
  if (availability === "ELADVA") return null
  const valtozatok = selectedVariant
    ? [selectedVariant]
    : (product.variants ?? [])
  const raktaron = valtozatok.some(
    (v) => v.manage_inventory && (v.inventory_quantity ?? 0) > 0,
  )
  const vehetoe =
    availability === "KAPHATO" && valtozatok.some(variantPurchasable)
  const db = selectedVariant ? scarcityCountOf(selectedVariant) : null

  let szoveg: string
  let pont: string
  let jel: "raktaron" | "rendelheto" | "nincs" | "nincs-ar"
  if (!vehetoe) {
    szoveg = t("stock.outOfStock")
    pont = "bg-tk-muted"
    jel = "nincs"
  } else if (!valtozatok.some(variantPriced)) {
    szoveg = t("stock.notOrderable")
    pont = "bg-tk-muted"
    jel = "nincs-ar"
  } else if (raktaron) {
    szoveg = db ? t("stock.inStockCount", { count: db }) : t("stock.inStock")
    pont = "bg-tk-ok"
    jel = "raktaron"
  } else {
    szoveg = t("stock.orderable")
    pont = "bg-tk-navy-2"
    jel = "rendelheto"
  }
  return (
    <p
      className="flex items-center gap-2 text-small text-tk-ink"
      data-testid="a2-keszlet"
      data-allapot={jel}
    >
      <span
        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${pont}`}
        aria-hidden="true"
      />
      {szoveg}
    </p>
  )
}
