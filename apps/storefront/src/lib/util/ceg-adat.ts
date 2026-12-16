/**
 * A CEGADAT-KERESES KIRAKAT-OLDALI SEGEDEI (acrobot 75504, Balazs 2026-12-16 19:18): az adoszam beirasa utan a ceg neve, iranyitoszama, varosa es utcaja a NAV-bol toltodik ki, a kirakat HATTERE
 * (`/store/tax-lookup`) kozvetitesevel (a vevo bongeszoje az OS-t es a NAV hitelesiteset nem latja). Tiszta fuggvenyek: a kereses kapuja (az adoszam alakja es ellenorzo szamjegye, hogy ne induljon hivas egy
 * felig beirt vagy elgepelt szamra) es az, hogy a vevo kezzel irt mezojet SOHA nem irjuk felul.
 */
const ALAK = /^(\d{8})(?:[\s-]*([1-5])(?:[\s-]*(\d{2}))?)?$/
const SULYOK = [9, 7, 3, 1, 9, 7, 3] as const

/** A helyes alaku adoszam nyolcjegyu torzse (az ellenorzo szamjegy is egyezik), vagy `null`. A hatter ugyanezt a szabalyt alkalmazza ujra. */
export function adoszamTorzs(bevitel: unknown): string | null {
  if (typeof bevitel !== "string") return null
  const talalat = ALAK.exec(bevitel.trim())
  if (!talalat) return null
  const torzs = talalat[1]!
  const osszeg = SULYOK.reduce((s, w, i) => s + w * Number(torzs[i]), 0)
  return (10 - (osszeg % 10)) % 10 === Number(torzs[7]) ? torzs : null
}

/** A keresesek ketszintes korlatja: latogatonkent percenkent nehany hivas (a bolt sajat, kozos kerete mogotte all). */
export const CEGADAT_KORLAT = { max: 8, ablakMs: 60 * 1000 } as const

export type CegTalalat = {
  status: "found"
  nev: string
  /** a szekhely cime, vagy `null` (a NAV nem adott hasznalhatot: akkor csak a nev toltodik) */
  cim: { iranyitoszam: string; varos: string; utca: string } | null
}
export type CegAdat = CegTalalat | { status: "nincs" }

/** A bolt `/store/tax-lookup` valaszabol a kirakat alakja; minden mas (nem talalt, nem tudjuk, nem elerheto, foglalt, furcsa test) `nincs`. */
export function cegAdatValaszbol(valasz: unknown): CegAdat {
  const v = valasz as {
    status?: unknown
    name?: unknown
    address?: { postal_code?: unknown; city?: unknown; line1?: unknown } | null
  } | null
  if (
    !v ||
    v.status !== "found" ||
    typeof v.name !== "string" ||
    !v.name.trim()
  )
    return { status: "nincs" }
  const a = v.address
  const cim =
    a &&
    typeof a.postal_code === "string" &&
    typeof a.city === "string" &&
    typeof a.line1 === "string" &&
    a.postal_code &&
    a.city &&
    a.line1
      ? { iranyitoszam: a.postal_code, varos: a.city, utca: a.line1 }
      : null
  return { status: "found", nev: v.name.trim(), cim }
}

/**
 * Szabad-e egy mezot kitolteni a talalattal: ha ures, vagy meg az van benne, amit mi toltottunk ki (a vevo nem irt bele). A vevo SAJAT, kezzel irt vagy javitott ertekehez soha nem nyulunk.
 */
export const felulirhato = (
  aktualis: string | undefined,
  utolsoKitoltes: string | undefined,
): boolean => !aktualis?.trim() || aktualis === utolsoKitoltes
