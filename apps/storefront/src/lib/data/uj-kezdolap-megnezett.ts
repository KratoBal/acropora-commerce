"use server"

import { kiegeszitoAzonositok } from "@modules/products/components/related-products/gondozott-kapcsolatok"
import { getProductPrice } from "@lib/util/get-product-price"

import { listProducts } from "./products"

export type MegnezettKartya = {
  id: string
  handle: string
  title: string
  thumbnail: string | null
  ar: string | null
  /** Elo allat (a kartya a fotot kitoltve mutatja); hianyzik: csomagolt termek (a foto egeszben). */
  eloAllat?: boolean
}

/**
 * A "MERT EZT NEZTED" SOR TARTALMA (A v2): a megnezett termek GONDOZOTT kiegeszitoi (`unas_accessory_ids`, ugyanaz az adat, mint a termeklap "Ami meg kellhet hozza" doboza). Ures vagy
 * ismeretlen termeknel `null`: a sor nem jelenik meg. Csak egyszeru, szerializalhato adat megy vissza a bongeszonek (a kliens-komponens nem tud szerver-komponenst rajzolni).
 */
export async function megnezettKiegeszitok(
  handle: string,
  countryCode: string,
): Promise<{ cim: string; termekek: MegnezettKartya[] } | null> {
  if (!handle || !/^[A-Za-z0-9_-]{1,200}$/.test(handle)) return null
  const {
    response: { products: talalat },
  } = await listProducts({
    countryCode,
    queryParams: { handle, limit: 1 },
  })
  const termek = talalat[0]
  if (!termek) return null
  const azonositok = kiegeszitoAzonositok(
    termek.metadata as Record<string, unknown> | null,
    12,
  )
  if (azonositok.length === 0) return null
  const {
    response: { products },
  } = await listProducts({
    countryCode,
    queryParams: { id: azonositok, limit: azonositok.length },
  })
  const sorrend = new Map(azonositok.map((id, i) => [id, i] as const))
  const termekek = [...products]
    .sort((a, b) => (sorrend.get(a.id) ?? 0) - (sorrend.get(b.id) ?? 0))
    .slice(0, 6)
    .map((p) => ({
      id: p.id,
      handle: p.handle ?? "",
      title: p.title ?? "",
      thumbnail: p.thumbnail ?? null,
      ar:
        getProductPrice({ product: p }).cheapestPrice?.calculated_price ?? null,
    }))
    .filter((p) => p.handle !== "")
  return termekek.length > 0 ? { cim: termek.title ?? "", termekek } : null
}
