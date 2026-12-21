import type { Marka } from "@lib/data/brands"
import { markaKepCim } from "@lib/util/marka-kep"
import { markaSzin } from "@lib/util/marka-szin"
import type { Csempe } from "@modules/categories/templates/commerce/kategoria-csempek.data"

/**
 * A MARKAOLDAL SABLON ADATAI (card 15b5ad54). A sablon CSAK akkor rajzolodik, ha a markanak van legalabb egy sablon-mezoje (szin, hero-kep, rovid mondat, tenyek, galeria): a tobbi marka oldala valtozatlan marad, amig az OS-ben
 * nem toltik ki (acrobot dontese kell hozza, hogy ez az indulo szabaly: a PR leirasa nevesiti).
 */
export const sablonVan = (marka: Marka): boolean =>
  Boolean(
    markaSzin(marka.accent_color) ||
    marka.hero_image_url ||
    marka.hero_image_mobile_url ||
    marka.tagline ||
    marka.facts?.length ||
    marka.gallery?.length,
  )

/**
 * A TENYEK SAVJA AZ ELO TERMEKSZAMMAL (K22, 2026-12-21). A marka tenyei az OS-ben begepelt szovegek, koztuk a "139 termék | nálunk kapható": az a szam a
 * begepeles napjan igaz, aztan elszalad (a teszt kirakat mai merese: Fauna Marin 139 a lapon, 138 a valosagban; Aquaforest 80 / 77; Maxspect 73 / 71;
 * Ecotech 29 / 30). A kirakat a termeklistahoz amugy is ismeri a gyujtemeny darabszamat, ezert egy "<szam> termék" alaku tenyt (a szoveg egy szam es
 * a "termék" szo, mas semmi) az ELO darabszam ir felul. Minden mas teny valtozatlan; ismeretlen darabszamnal (a lekeres elbukott) a tarolt szoveg marad.
 */
export function eloTenyek(
  facts: readonly { value: string; label: string }[] | undefined,
  termekDb: number | null | undefined,
): { value: string; label: string }[] {
  const tenyek = [...(facts ?? [])]
  if (
    typeof termekDb !== "number" ||
    !Number.isFinite(termekDb) ||
    termekDb < 0
  )
    return tenyek
  // a begepelt szovegek "1 234" alakot hasznalnak: az elo szam is ezres tagolassal (barracuda, #1183). Sajat tagolas, mert a hu-HU Intl a negyjegyuet nem tagolja
  // ("1234", a "12 345" igen), a tagolo pedig fix szokoz, hogy a szam ne torjon ketto a sor veget
  const szam = String(Math.trunc(termekDb)).replace(
    /\B(?=(\d{3})+(?!\d))/g,
    "\u00a0",
  )
  return tenyek.flatMap((teny) => {
    if (!/^\d[\d\s.]*\s+term[ée]k$/i.test(teny.value.trim())) return [teny]
    // nulla termeknel a "0 termék | nálunk kapható" sor allitas lenne, nem tenyek: elmarad
    return termekDb === 0 ? [] : [{ ...teny, value: `${szam} termék` }]
  })
}

/** Ennyi kategoria-csempe latszik legfeljebb. */
export const MARKA_CSEMPE_MAX = 8

type TermekKategoriaval = {
  thumbnail?: string | null
  categories?:
    | {
        id: string
        name?: string | null
        handle?: string | null
        parent_category_id?: string | null
        parent_category?: { parent_category_id?: string | null } | null
      }[]
    | null
}

/**
 * A MARKA KATEGORIA-CSEMPEI: a marka termekeinek MASODIK SZINTU kategoriai (a gyoker, a "Termekek", nem csempe: az mindent jelent), a csempe kepe a SZERKESZTETT kategoria-kep (`category_images`, kulcs: a kategoria handle-je),
 * vagy a kategoria elso termekenek fotoja a markan belul (Balazs szabalya: kategoria-kep vagy termekfoto, generalt soha), a link a markaoldal termeklistaja a kategoriara szurve (`?kategoria=<handle>`). A tiszta resz: `csempekBol`.
 */
/** A marka csempeje: a kategoria handle-je is kell, mert az hatarozza meg a szurest (`?kategoria=<handle>`). */
export type MarkaCsempe = Csempe & { handle: string }

export function csempekBol(
  termekek: readonly TermekKategoriaval[],
  markaHandle: string,
  kategoriaKepek: Record<string, string> = {},
): MarkaCsempe[] {
  const sorok = new Map<
    string,
    { id: string; nev: string; handle: string; db: number; kep: string | null }
  >()
  for (const termek of termekek) {
    for (const kategoria of termek.categories ?? []) {
      // CSAK A MASODIK SZINT (a gyoker kozvetlen gyereke): a termek a teljes lancot hordozza (gyoker, kozbulso, level), a gyoker "mindent" jelent, a level tul apro egy csempenek
      if (
        !kategoria.handle ||
        !kategoria.parent_category_id ||
        !kategoria.parent_category ||
        kategoria.parent_category.parent_category_id
      )
        continue
      const sor = sorok.get(kategoria.id) ?? {
        id: kategoria.id,
        nev: (kategoria.name ?? "").trim() || kategoria.handle,
        handle: kategoria.handle,
        db: 0,
        kep: null,
      }
      sor.db += 1
      if (!sor.kep && termek.thumbnail) sor.kep = termek.thumbnail
      sorok.set(kategoria.id, sor)
    }
  }
  return Array.from(sorok.values())
    .sort((a, b) => b.db - a.db || a.nev.localeCompare(b.nev, "hu"))
    .slice(0, MARKA_CSEMPE_MAX)
    .map((sor) => ({
      id: sor.id,
      nev: sor.nev,
      handle: sor.handle,
      // A SZURES A MARKAOLDALON BELUL MARAD (acrobot 74247: ez a bolt-a-boltban lenyege): a csempe a termeklistara ugrik, es azt a kategoriara szuri; sima `<a>` (a szurt lista dinamikus ut)
      href: `/marka/${encodeURIComponent(markaHandle)}?kategoria=${encodeURIComponent(sor.handle)}#termekek`,
      teljesBetoltes: true,
      // a szerkesztett kep CSAK a bolt sajat, normalizalt cime lehet (`markaKepCim`); egyebkent a termekfoto
      kep:
        markaKepCim(kategoriaKepek[sor.handle] ?? kategoriaKepek[sor.id]) ??
        sor.kep,
      alkategoriak: [],
    }))
}
