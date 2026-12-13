"use server"

import { getProductPrice } from "@lib/util/get-product-price"

import { listProducts } from "./products"
import type { MegnezettKartya } from "./uj-kezdolap-megnezett"

const HANDLE = /^[A-Za-z0-9_-]{1,200}$/
const LEGFELJEBB = 6

/**
 * A "NEMREG NEZTED" SOR ADATA (A v2 termekoldal, card e9517f61): a vevo bongeszojeben tarolt, megnezett termekek handle-jei alapjan a termekek NEVE, KEPE, ARA, a bongeszo sorrendjeben (a legujabb elol). A bongeszo
 * csak a handle-ket kuldi, tarolas nelkul; ismeretlen vagy ervenytelen handle kimarad; csak egyszeru, szerializalhato adat megy vissza. A mostani termek maga nem szerepel (azt a hivo kihagyja a listabol).
 */
export async function megnezettKartyak(
  handles: string[],
  countryCode: string,
): Promise<MegnezettKartya[]> {
  if (!Array.isArray(handles)) return []
  const tiszta = Array.from(
    new Set(handles.filter((h) => typeof h === "string" && HANDLE.test(h))),
  ).slice(0, LEGFELJEBB)
  if (tiszta.length === 0) return []
  const {
    response: { products },
  } = await listProducts({
    countryCode,
    queryParams: { handle: tiszta, limit: tiszta.length },
  })
  const sorrend = new Map(tiszta.map((h, i) => [h, i] as const))
  return [...products]
    .sort(
      (a, b) =>
        (sorrend.get(a.handle ?? "") ?? 0) - (sorrend.get(b.handle ?? "") ?? 0),
    )
    .map((p) => ({
      id: p.id,
      handle: p.handle ?? "",
      title: p.title ?? "",
      thumbnail: p.thumbnail ?? null,
      ar:
        getProductPrice({ product: p }).cheapestPrice?.calculated_price ?? null,
    }))
    .filter((p) => p.handle !== "")
}
