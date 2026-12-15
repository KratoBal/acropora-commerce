/**
 * A MARKAOLDAL KEPEI CSAK A BOLT SAJAT KEPEI LEHETNEK (card 15b5ad54; barracuda on #1084): a kep-cim a kirakat `<img>`-jebe es `<source srcset>`-jebe kerul, ezert ITT is ellenorzott (a harmadik zar az OS es a commerce utan), es a
 * NORMALIZALT cimet adja vissza, nem a nyers szoveget. Egy cim akkor jo, ha (1) NINCS benne szokoz vagy sorvege (a nyers szoveg egy `srcset`-ben tobb jeloltet es egy masik hosztot hozhatna: "a.jpg 1x, https://idegen/p.gif 2x"),
 * (2) https, (3) a bolt hattereinek (`NEXT_PUBLIC_MEDUSA_BACKEND_URL`) UGYANAZON az origin-jen van, (4) a normalizalt utvonala `/static/` alatt all (a `/static/../x` kiesik). Rossz cim: `null`, a kep nem rajzolodik.
 * Ugyanez a szabaly a `next.config.js` kep-mintaja (`/static/**` a hatter hosztjan).
 */
export function markaKepCim(
  ertek: unknown,
  hatter: string | undefined = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL,
): string | null {
  if (typeof ertek !== "string" || ertek.length === 0 || ertek.length > 2000)
    return null
  if (/\s/.test(ertek)) return null
  try {
    const kep = new URL(ertek)
    const own = new URL(hatter ?? "")
    if (kep.protocol !== "https:" || own.protocol !== "https:") return null
    if (kep.origin !== own.origin) return null
    if (!kep.pathname.startsWith("/static/")) return null
    return kep.href
  } catch {
    return null
  }
}
