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
 * vagy a kategoria elso termekenek fotoja a markan belul (Balazs szabalya: kategoria-kep vagy termekfoto, generalt soha), a link a kategoria lapja a markara szurve (`?marka=<gyujtemeny>`). A tiszta resz: `csempekBol`.
 */
export function csempekBol(
  termekek: readonly TermekKategoriaval[],
  gyujtemenyId: string,
  kategoriaKepek: Record<string, string> = {},
): Csempe[] {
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
      href: `/categories/${sor.handle}?marka=${encodeURIComponent(gyujtemenyId)}`,
      // a szerkesztett kep CSAK a bolt sajat, normalizalt cime lehet (`markaKepCim`); egyebkent a termekfoto
      kep:
        markaKepCim(kategoriaKepek[sor.handle] ?? kategoriaKepek[sor.id]) ??
        sor.kep,
      alkategoriak: [],
    }))
}
