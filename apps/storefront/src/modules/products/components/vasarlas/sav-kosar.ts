"use client"

import { useEffect, useRef, useState } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import { convertToLocale } from "@lib/util/money"
import { orderUnitOf } from "@modules/products/components/product-actions/minimum-order-quantity"
import { variantPriced } from "@modules/products/components/stock-state/availability"

import { useVasarlas } from "./kontextus"

/** A valasztohoz gorget, es a fokusz is odamegy: billentyuvel vagy felolvasoval a vevo nem marad a savon (barracuda 73205). */
function valasztohoz() {
  const valaszto = document.getElementById("vaz-mennyiseg")
  valaszto?.scrollIntoView({ behavior: "smooth", block: "center" })
  valaszto
    ?.querySelector<HTMLElement>(
      "button:not([disabled]), select, input, [href], [tabindex]:not([tabindex='-1'])",
    )
    ?.focus({ preventScroll: true })
}

/**
 * A FO GOMBON KIVULI "KOSARBA" (a telefonos ragados sav es Sutyerak termekcsikja): a lap vasarlasi allapotabol ugyanaz a felirat, ugyanaz a hozzaadas es ugyanaz a visszajelzes.
 * Provider nelkul `null`.
 */
export function useSavKosar({
  valasztasElott,
}: {
  /** Ha elobb valtozatot kell valasztani: ez fut az ugras elott (a csik itt zarja be az ablakot). */
  valasztasElott?: () => void
} = {}) {
  const t = useTranslate()
  const a = useVasarlas()
  const [kesz, setKesz] = useState(false)
  const [hozzaadva, setHozzaadva] = useState(false)
  const idozito = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (idozito.current !== null) window.clearTimeout(idozito.current)
    },
    [],
  )
  if (!a) return null

  const egyseg = (
    a.selectedVariant as
      | {
          calculated_price?: {
            calculated_amount?: number
            currency_code?: string
          }
        }
      | undefined
  )?.calculated_price
  const osszeg =
    typeof egyseg?.calculated_amount === "number" && egyseg.currency_code
      ? convertToLocale({
          amount: egyseg.calculated_amount * a.quantity,
          currency_code: egyseg.currency_code,
        })
      : null
  const mertek = orderUnitOf(a.product)
  const darab = mertek
    ? `${a.quantity} ${mertek}`
    : t("product.pieces", { count: a.quantity })
  const valasztani = !a.selectedVariant || !a.isValidVariant
  // a kivalasztott, ar nelkuli valtozatot a bolt nem engedi kosarba (tobbvaltozatu termeken a masiknak lehet ara)
  const arNelkul = !valasztani && !variantPriced(a.selectedVariant)

  return {
    /** A beallitott mennyiseg ara ("3 db · 31 500 Ft"), egy darabnal `null`: ott a lap sajat egysegara all. */
    tobbDarab: a.quantity > 1 && osszeg ? { darab, osszeg } : null,
    /** A beallitott mennyiseg ara, egynel is; `null`: meg nincs kivalasztott valtozat, vagy nincs ara. */
    osszeg,
    kesz,
    hozzaadva,
    toltes: a.isAdding,
    tiltva: arNelkul || (a.disabled && !valasztani),
    felirat: kesz
      ? t("ujKezdolap.inCart")
      : valasztani
        ? t("product.chooseVariant")
        : arNelkul
          ? t("stock.notOrderable")
          : t("cart.add"),
    hiba: a.kosarVisszajelzes?.hiba ? a.kosarVisszajelzes.szoveg : null,
    kattintas: async () => {
      if (valasztani) {
        if (!valasztasElott) return valasztohoz()
        valasztasElott()
        // az ablak zarasa elobb fejezodjon be: az meg gorgeteszarat old es fokuszt tesz vissza
        window.setTimeout(valasztohoz, 0)
        return
      }
      if ((await a.handleAddToCart()) !== true) return
      setKesz(true)
      setHozzaadva(true)
      if (idozito.current !== null) window.clearTimeout(idozito.current)
      idozito.current = window.setTimeout(() => setKesz(false), 1400)
    },
  }
}
