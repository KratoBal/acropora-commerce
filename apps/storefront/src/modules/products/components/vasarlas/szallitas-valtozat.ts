import type { HttpTypes } from "@medusajs/types"

/**
 * A TERMEKLAP "SZALLITAS ES GARANCIA" BLOKKJANAK HARMAS VALTOZATA (a V2.1 szovegvazlat B1, B2, B3; Balazs 2026-12-15 14:03 UTC, "mehet ahogy Luca irta"):
 *   eloAllat   a harom elo allat gyoker alatt (a hivo a `vilagaTermeknek`-bol adja), "Atvetel es garancia"
 *   vegyszer   fogyo, nem elo termek: vegyszer, adalek, so, nyomelem, eledel (felbontott csomag szabaly)
 *   technikai  minden mas: vilagitas, aramoltato, lehabzo, meroeszkoz (jotallas sor)
 *
 * A VEGYSZER-LISTA a kategoria handle-jeibol all (a termek a teljes kategoria-lancot hordozza, tehat egy marka-alkategoria, pl. a `tengeri-so` alatti `aquaforest-tengeri-so`, a szulo handle-jen is talalat). A listat acrobot hagyja jova;
 * ha egy kategoria hianyzik belole, a termek a technikai szoveget kapja (jotallas), ami ARTALMATLAN HIANY (nem ir elo olyat, ami nem igaz), ellentetben a fordított iranyaval.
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
): SzallitasValtozat {
  if (eloAllat) return "eloAllat"
  const kategoriak = termek?.categories ?? []
  return kategoriak.some((kategoria) =>
    (VEGYSZER_KATEGORIAK as readonly string[]).includes(kategoria.handle ?? ""),
  )
    ? "vegyszer"
    : "technikai"
}
