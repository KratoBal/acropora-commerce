import { lapSzegmens } from "./rum"

/**
 * HOL FUTHAT A BOLTON KIVULI SZKRIPT (a Fogyasztobarat widgetje, es a merokodok: GA4, Google Ads, Meta pixel). Egy ilyen szkript azt latja, amit
 * a vevo a lapon lat es beir, ezert a penztar, a fiok, a belepes, a jelszo es a levelbol nyilo lapok kozul egyiken sem fut.
 *
 * ZART LISTA: egy lap akkor nyitott, ha ITT all. Uj lap alapbol zart; a `kulso-szkript.spec.ts` az `app` mappait veszi sorra, es minden uj laprol
 * dontest ker. A visszaigazolo lap (`order`) csak a merokodnak nyitott: a vasarlas esemenye ott szuletik.
 */
export const NYITOTT_LAPOK: readonly string[] = [
  "", // a kezdolap
  "ajandekkartya",
  "cart",
  "categories",
  "cegtortenet",
  "collections",
  "elerhetosegek",
  "erkezo-allatok",
  "fizetes",
  "hamarosan",
  "jogi",
  "kategoriak",
  "marka",
  "mi-a-gond",
  "reef-inditas",
  "rolunk",
  "store",
  "szallitas",
  "termek",
  "tudastar",
  "valogatas",
]

export type KulsoSzkript = "widget" | "merokod"
const CSAK_MEROKODNAK: readonly string[] = ["order"]

export const kulsoSzkriptMehet = (
  utvonal: string,
  melyik: KulsoSzkript,
): boolean => {
  const lap = lapSzegmens(utvonal) ?? ""
  return (
    NYITOTT_LAPOK.includes(lap) ||
    (melyik === "merokod" && CSAK_MEROKODNAK.includes(lap))
  )
}

/**
 * MELYIK VAN MAR EBBEN A DOKUMENTUMBAN. A betoltott szkriptet kiszedni nem lehet, es a lapvaltas (Next) a dokumentumot megtartja: ha egy nyitott
 * laprol zart lapra megyunk, a zart lapnak UJ dokumentum kell. Az ablakon all, mert a teljes betoltes ezt is nullazza.
 */
type Ablak = Window & { __acrKulsoSzkript?: KulsoSzkript[] }

export function kulsoSzkriptBetoltve(melyik: KulsoSzkript): void {
  const ablak = window as Ablak
  ablak.__acrKulsoSzkript = [...(ablak.__acrKulsoSzkript ?? []), melyik]
}

/** Van-e a dokumentumban olyan kulso szkript, amelyik ezen a lapon nem futhat. */
export const ujDokumentumKell = (utvonal: string): boolean =>
  ((window as Ablak).__acrKulsoSzkript ?? []).some(
    (melyik) => !kulsoSzkriptMehet(utvonal, melyik),
  )
