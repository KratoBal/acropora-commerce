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

/**
 * A VILAGOS LOGO JELZOJE (kartya d42025e2, acrobot 77558). Van gyarto, akinek a logoja FEHER, atlatszo alapon (az Ecotech): a logo-chip feher hattereben
 * lathatatlan, a gyarto oldala sotet valtozatot nem ad, a logot pedig nem szinezzuk at. Ezert a logo cime vegere kerulhet a jelzo (`#logo-vilagos`): a
 * kirakat ilyenkor a marka SZINEVEL hatterezi a chipet (a logo valtozatlanul rajta marad), a kezdolapi logosavon pedig sotet sziluettkent rajzolja.
 * A jelzo a cim FRAGMENSE: a bolt kepcimenek maga nem resze, a bongeszo nem kuldi el, az OS es a hatter `logoUrl` mezoje valtoztatas nelkul tarolja
 * (egy ures vagy mas fragmens semmit nem jelent). A jelzot ITT vesszuk le, hogy se az `<img src>`, se a kozossegi kep cime ne hordozza.
 */
export const VILAGOS_LOGO_JEL = "logo-vilagos"

/** A logo cime a jelzo (a fragmens) nelkul, es hogy a jelzo `#logo-vilagos` volt-e. */
export function logoJelzovel(ertek: string): { cim: string; vilagos: boolean } {
  const i = ertek.indexOf("#")
  if (i < 0) return { cim: ertek, vilagos: false }
  return {
    cim: ertek.slice(0, i),
    vilagos: ertek.slice(i + 1) === VILAGOS_LOGO_JEL,
  }
}

/**
 * A MARKA LOGOJA A MARKAOLDALRA: a bolt sajat, normalizalt kepcime (`markaKepCim`, a jelzo nelkul) es a jelzo; `null`, ha nincs hasznalhato logo.
 */
export function markaLogo(
  ertek: unknown,
  hatter: string | undefined = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL,
): { src: string; vilagos: boolean } | null {
  if (typeof ertek !== "string") return null
  const { cim, vilagos } = logoJelzovel(ertek)
  const src = markaKepCim(cim, hatter)
  return src ? { src, vilagos } : null
}

/**
 * A HERO-KEP FOKUSZA (acrobot 77940, 2026-12-22; OS #3637). A gyarto bannere nem mindig a mi hero-nkhoz van komponalva (a Red Sea kepen harom szekreny all pont ott, ahol a szoveg), a fajlt pedig nem
 * szerkesztjuk. A hero a kepet a keretehez vagja (`object-fit: cover`), ezert egy dolgot lehet allitani: a vagas vizszintes helyet. A beallitas az ASZTALI hero-kep cimenek VEGEN all, `#fokusz-70` alakban
 * (0: a kep bal szele marad latszik, 50: kozep, az alapertelmezes, 100: a jobb szele), ugyanugy, mint a vilagos logo `#logo-vilagos` jelzoje: a fragmens a kep cimenek nem resze, a bongeszo nem kuldi el,
 * az OS es a hatter brand-modulja valtoztatas nelkul tarolja. A jelzot ITT vesszuk le, hogy se az `<img src>`, se mas ne hordozza. Ami nem ervenyes jelzo (nem szam, 100 fole, mas fragmens): nincs fokusz, a
 * kozepre vagas marad (az OS a rossz jelzot mentesnel elutasitja, ez a masodik zar).
 */
export const HERO_FOKUSZ_ALAP = 50
const HERO_FOKUSZ_JEL = /^fokusz-(\d{1,3})$/

export function heroFokuszJelzovel(ertek: string): {
  cim: string
  fokusz: number | null
} {
  const i = ertek.indexOf("#")
  if (i < 0) return { cim: ertek, fokusz: null }
  const jel = HERO_FOKUSZ_JEL.exec(ertek.slice(i + 1))
  const fokusz = jel ? Number(jel[1]) : NaN
  return {
    cim: ertek.slice(0, i),
    fokusz:
      Number.isInteger(fokusz) && fokusz >= 0 && fokusz <= 100 ? fokusz : null,
  }
}

/** Az asztali hero-kep: a bolt sajat, normalizalt kepcime (a jelzo nelkul) es a fokusz (`null`: nincs, kozep); `null`, ha nincs hasznalhato kep. */
export function markaHero(
  ertek: unknown,
  hatter: string | undefined = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL,
): { src: string; fokusz: number | null } | null {
  if (typeof ertek !== "string") return null
  const { cim, fokusz } = heroFokuszJelzovel(ertek)
  const src = markaKepCim(cim, hatter)
  return src ? { src, fokusz } : null
}
