/**
 * A JOGI HELYORZO NEM KERULHET A VEVO ELE (atallasi terv E6, acrobot 76463; murena K9-listaja a d42025e2 kartyan). A kirakat
 * szotaraban negy szoveg hordoz `[KITOLTENDO: ...]` (angolul `[TO BE FILLED IN: ...]`) jelolest, ahol a jogi szoveg meg hianyzik.
 * A jeloles a szotarban MARAD (megmutatja, hol hianyzik meg a szoveg, es a vevoi szovegek katalogusa ezert hagyja ki a kulcsot),
 * de a vevo nem latja: a megjelenites leveszi, es ha utana nem marad szoveg, az egesz sor elmarad (`null`).
 *
 * UTASITAS VAGY JOGI ALLITAS (barracuda 76488): egy utasitas vagy keres ("Jelold meg ...", "kerjuk, jelezd ...") a jeloles nelkul is
 * mehet. Egy JOGI ALLITAS viszont (az adatkezelesi mondat: "Az adataidat csak ... hasznaljuk") eppen az, amire a jogi ellenorzes var:
 * ellenorzes nelkul hamis igeret lehet a vevo elott. Ilyen szovegnel a hivo `{ allitas: true }`-t ad, es a helyorzo jelenlete az
 * EGESZ sort elhagyja, amig a szoveg ki nem toltott.
 */
const HELYORZO_RESZ = /\s*\[(?:KITÖLTENDŐ|TO BE FILLED IN)[^\]]*\]/g

/** A szoveg a helyorzo resz(ek) nelkul; `null`, ha semmi nem marad, vagy jogi allitasnal, ha helyorzo van benne (a sor elmarad). */
export function helyorzoNelkul(
  szoveg: string,
  opciok: { allitas?: boolean } = {},
): string | null {
  if (opciok.allitas && new RegExp(HELYORZO_RESZ.source).test(szoveg))
    return null
  const tiszta = szoveg.replace(HELYORZO_RESZ, "").trim()
  return tiszta.length > 0 ? tiszta : null
}

/**
 * A NYITOTT JELOLO (KITOLTENDO) A SZOTAR MELYIK KULCSAIN ALL (E6 orzo, acrobot 77687): a kulcs-utak (`guestOrder.privacyNote`), a szotar sorrendjeben, egyszer-egyszer. Az orzo (`helyorzo-hivok.spec.ts`) ebbol tudja, melyik kulcsot
 * szabad csak a `helyorzoNelkul`-on at kirajzolni, a kiadasi kapu (`/api/health/lablec-szovegek`) pedig ebbol adja, hany jogi szoveg var meg kitoltesre (a vevo ezeket nem latja, de a lista csak akkor zold, ha elfogytak).
 */
export function helyorzosKulcsok(szotar: unknown, elotag = ""): string[] {
  if (typeof szotar === "string")
    return /KITÖLTENDŐ|TO BE FILLED IN/.test(szotar) && elotag ? [elotag] : []
  if (szotar && typeof szotar === "object")
    return Object.entries(szotar).flatMap(([k, v]) =>
      helyorzosKulcsok(v, elotag ? `${elotag}.${k}` : k),
    )
  return []
}
