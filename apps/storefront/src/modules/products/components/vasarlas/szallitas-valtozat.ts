import type { HttpTypes } from "@medusajs/types"

import { kategoriaFelmenoi } from "@lib/util/kategoria-fa"

/**
 * A TERMEKLAP "SZALLITAS ES GARANCIA" BLOKKJANAK HARMAS VALTOZATA (a V2.1 szovegvazlat B1, B2, B3; Balazs 2026-12-15 14:03 UTC, "mehet ahogy Luca irta"):
 *   eloAllat   a harom elo allat gyoker alatt (a hivo a `vilagaTermeknek`-bol adja), "Atvetel es garancia"
 *   vegyszer   fogyo, nem elo termek: vegyszer, adalek, so, nyomelem, eledel (felbontott csomag szabaly)
 *   technikai  minden mas: vilagitas, aramoltato, lehabzo, meroeszkoz (jotallas sor)
 *
 * A VEGYSZER-LISTA a kategoria handle-jeibol all, acrobot jovahagyta (74417). A termek SAJAT kategoria-listaja NEM hordozza a szulo-lancot (barracuda merese a #1088-on, teszt Medusa: 644 termekbol, ami a hat ag alatt all, 25-nek
 * nincs a sajat listajaban a hat handle egyike sem, pl. az `algairtok`, `aiptasia-irtok`, `bakteriumkulturak` alatti termekek), ezert a lancot a KATALOGUSBOL epitjuk a `parent_category_id`-n (`kategoriaFelmenoi`), mint a vilag-valto.
 * Ha egy kategoria hianyzik a listabol, a termek a technikai szoveget kapja (jotallas), ami ARTALMATLAN HIANY (nem ir elo olyat, ami nem igaz), ellentetben a fordított iranyaval.
 */
export const VEGYSZER_KATEGORIAK = [
  "aminosavak-es-vitaminok",
  "eledelek",
  "nyomelemek",
  "problemamegoldas",
  "tengeri-so",
  "vizkezeles",
] as const

export type SzallitasValtozat = "eloAllat" | "vegyszer" | "technikai"

export function szallitasValtozat(
  termek: Pick<HttpTypes.StoreProduct, "categories"> | null | undefined,
  eloAllat: boolean,
  katalogus: {
    id?: string | null
    name?: string | null
    handle?: string | null
    parent_category_id?: string | null
  }[] = [],
): SzallitasValtozat {
  if (eloAllat) return "eloAllat"
  const sajat = termek?.categories ?? []
  const kezek = new Set<string>()
  for (const kategoria of sajat) {
    if (kategoria.handle) kezek.add(kategoria.handle)
    if (kategoria.id)
      for (const felmeno of kategoriaFelmenoi(kategoria.id, katalogus))
        kezek.add(felmeno.handle)
  }
  return (VEGYSZER_KATEGORIAK as readonly string[]).some((handle) =>
    kezek.has(handle),
  )
    ? "vegyszer"
    : "technikai"
}
