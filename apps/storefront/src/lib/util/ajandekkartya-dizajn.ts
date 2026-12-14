import type { Key } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import { biztonsagosCim } from "@modules/kezdolap/szovegek"
import { AJANDEKKARTYA_DIZAJNOK } from "./ajandekkartya-vasarlas"

/**
 * A KIRAKAT DIZÁJN-LISTÁJA (fc2b3d19): amit a webshop ad (`GET /store/gift-card-designs`, az OS írja), vagy ha az üres, a lap saját
 * próbakártyái. A kettő ugyanarra az alakra jut, így az űrlap nem tudja, honnan jött a lista.
 *
 *   id     a vásárlás `design_id`-je: a webshop `slug`-ja, vagy a próbakártya azonosítója
 *   nev    a vevő nyelvén: az OS-nél a `name_hu` / `name_en`, a próbakártyánál a szótárból
 *   kep    a dizájn képe (https vagy bolti út), vagy null: ilyenkor a `hatter` színes lapja áll a helyén
 *   hatter a kép nélküli lap színe; az OS dizájnjainál a próbakártyák színei körbe
 */

export type BoltDizajn = {
  slug: string
  name_hu: string
  name_en: string
  image_url: string | null
}

export type KirakatDizajn = {
  id: string
  nev: string
  kep: string | null
  hatter: string
}

export const kirakatDizajnok = (
  bolt: readonly BoltDizajn[],
  locale: Locale,
  t: (kulcs: Key) => string,
): KirakatDizajn[] => {
  if (bolt.length === 0)
    return AJANDEKKARTYA_DIZAJNOK.map((d) => ({
      id: d.id,
      nev: t(d.nev),
      kep: null,
      hatter: d.hatter,
    }))
  return bolt.map((d, i) => ({
    id: d.slug,
    nev: locale === "en" ? d.name_en : d.name_hu,
    // a webshop is csak https-t vagy bolti utat fogad; itt a kezdőlap képeivel azonos szabály áll, ha mégis más jönne
    kep: d.image_url ? (biztonsagosCim(d.image_url)?.href ?? null) : null,
    hatter: AJANDEKKARTYA_DIZAJNOK[i % AJANDEKKARTYA_DIZAJNOK.length]!.hatter,
  }))
}
