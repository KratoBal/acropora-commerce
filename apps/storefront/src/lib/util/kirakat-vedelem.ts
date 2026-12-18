/**
 * A KIRAKAT JELSZAVAS VEDELME (atallasi terv E5, acrobot 76440, 2026-12-18): a fokozatos elesites 2. lepeseben ("nehany valodi
 * rendeles") az eles kirakat mar fut, de meg csak belso vevo rendelhet rajta. A teszt kirakatot a proxy vedi (Coolify basic auth),
 * az eles kirakat viszont uj kontener, es a vedelme NE egy kezi proxy-beallitason alljon: a kapcsolo itt van, a kodban, alapbol KI.
 *
 *   KIRAKAT_VEDELEM=jelszo        bekapcsolva (CSAK a pontos szo; minden mas, a hiany is: ki)
 *   KIRAKAT_VEDELEM_HOZZAFERES    "felhasznalo:jelszo", a jelszo legalabb 12 jel
 *
 * FAIL-CLOSED: bekapcsolt vedelem rossz vagy hianyzo hozzaferessel nem engedi at a latogatot (503). Egy elgepelt beallitas nem
 * nyitja meg a boltot, hanem lezarja. A valasz minden esetben `noindex`, es nem gyorsitotarazhato.
 *
 * AMIT NEM VED, SZANDEKOSAN: a middleware matcheren kivuli utakat (`/api/*`: az egeszsegjelzok, a CSP-jelentes, a Stripe
 * visszateres, a revalidate a sajat titkaval; `/_next/static`, kepek), mert ezek boltadatot nem adnak ki, es a fizetes
 * visszaterese nem allhat meg egy jelszokeresen.
 *
 * Az osszevetes allando ideju: a middleware az edge futasidoben fut, ahol a node `timingSafeEqual` nincs.
 */

export type VedelemDontes =
  | { kind: "ki" }
  | { kind: "beenged" }
  | { kind: "jelszot-ker" }
  | { kind: "beallitas-hiba" }

/** A hozzaferes a beallitasbol, vagy `null`, ha hianyzik vagy gyenge (ilyenkor a bekapcsolt vedelem zar). */
export function vedelemHozzaferes(
  env: Record<string, string | undefined>,
): { felhasznalo: string; jelszo: string } | null {
  const nyers = env.KIRAKAT_VEDELEM_HOZZAFERES ?? ""
  const i = nyers.indexOf(":")
  if (i <= 0) return null
  const felhasznalo = nyers.slice(0, i)
  const jelszo = nyers.slice(i + 1)
  if (jelszo.length < 12) return null
  return { felhasznalo, jelszo }
}

/** Allando ideju szoveg-osszevetes: a hossz-elteres is vegigmegy a ciklusan, es a kulonbseg egyetlen szamban gyulik. */
export function egyenlo(a: string, b: string): boolean {
  const hossz = Math.max(a.length, b.length)
  let kulonbseg = a.length ^ b.length
  for (let i = 0; i < hossz; i++)
    kulonbseg |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  return kulonbseg === 0
}

/** A dontes egy keresre, az `Authorization` fejlecbol. */
export function vedelemDontes(
  env: Record<string, string | undefined>,
  authorization: string | null,
): VedelemDontes {
  if (env.KIRAKAT_VEDELEM !== "jelszo") return { kind: "ki" }
  const hozzaferes = vedelemHozzaferes(env)
  if (!hozzaferes) return { kind: "beallitas-hiba" }
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(authorization ?? "")
  if (!m) return { kind: "jelszot-ker" }
  let dekodolt: string
  try {
    dekodolt = new TextDecoder().decode(
      Uint8Array.from(atob(m[1]!), (c) => c.charCodeAt(0)),
    )
  } catch {
    return { kind: "jelszot-ker" }
  }
  const i = dekodolt.indexOf(":")
  if (i < 0) return { kind: "jelszot-ker" }
  // mindket osszevetes lefut, hogy a felhasznalonev helyessege ne latszodjon az idon
  const felhasznaloJo = egyenlo(dekodolt.slice(0, i), hozzaferes.felhasznalo)
  const jelszoJo = egyenlo(dekodolt.slice(i + 1), hozzaferes.jelszo)
  return felhasznaloJo && jelszoJo
    ? { kind: "beenged" }
    : { kind: "jelszot-ker" }
}

/** A fejlecek, amelyek a vedett bolt minden valaszara jarnak (a beengedettre is). */
export const VEDETT_FEJLECEK: Readonly<Record<string, string>> = {
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "private, no-store",
}
