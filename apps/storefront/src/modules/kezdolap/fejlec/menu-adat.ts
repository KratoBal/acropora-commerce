import { kulcs } from "@lib/util/fejlec-menu-pontok"
import { menubenLathato } from "@lib/util/kategoria-metaadat"
import type { Szovegek } from "@modules/kezdolap/szovegek"

/**
 * A DESIGN LENYILO MENUJENEK ADATA A VALODI MEDUSA KATEGORIAKBOL (Balazs,
 * 2026-10-20: "a menu az legyen amit a design csinalt", a tartalom a mi
 * adatunk). A terv oszlopai es linkjei NEM innen jonnek, hanem a bolt
 * kategoria-fajabol; ahol a tervnek van olyan pontja, amihez nincs valodi
 * kategoria, az kimarad: nem talalunk ki menupontot.
 *
 * === A SZABALY ===
 *
 * Egy menupont a szerkeszthetoen megadott gyoker-handle-okbol (`fejlec.N.
 * kategoriak`) kapja az oszlopait:
 *
 *   - ha EGYETLEN gyoker van megadva (es talalt), es annak a gyerekeinek
 *     vannak sajat gyerekeik (Technika > Vilagitas > LED-lampak), akkor az
 *     oszlopok a gyerekek, a linkjeik az unokak;
 *   - kulonben (tobb gyoker, vagy lapos fa: Elollat = Halak, Korallok,
 *     Gerinctelenek) az oszlopok maguk a gyokerek, a linkjeik a gyerekeik.
 *
 * A handle-t ekezet- es kisbetu-fuggetlenul keresi (`kulcs`), mint a regi
 * fejlec, es amit nem talal (nincs ilyen gyoker, vagy ures a boltban), azt
 * kihagyja. A panelben legfeljebb 5 oszlop latszik (a tobbi az "Osszes" hivatkozasra marad), az oszlop linkjei 8-ra korlatozottak, a
 * kiirt nev a `nevek` terkep szerint (a szulo-elotag nelkul).
 */
export type MenuKategoria = {
  id: string
  name: string
  handle?: string | null
  /** A kategoria-kezelo jelzoi (`show_in_menu`); hianyaban a kategoria a menuben latszik. */
  metadata?: Record<string, unknown> | null
  /** No published product in or below it (`listNonEmptyRootCategories`); missing or false: it shows. */
  empty?: boolean
  category_children?: readonly MenuKategoria[] | null
}

export type MenuLink = { nev: string; href: string }
export type MenuOszlop = { cim: string; href: string; linkek: MenuLink[] }
export type MenuKartya = {
  cim: string
  szoveg: string
  felirat: string
  href: string | null
  /** A kartya szovege kitalalt allitas, amig az OS nem irt sajatot. */
  minta: boolean
}
export type MenuPont = {
  felirat: string
  /** Az "Osszes" hivatkozas, csak ha tobb kategoria van, mint amennyi oszlop latszik. */
  osszes: MenuLink | null
  /** A menupont sajat cime, ha NINCS lenyiloja (vagy a fejlec-felirat linkje). */
  href: string | null
  oszlopok: MenuOszlop[]
  kartya: MenuKartya | null
}

/** A panelben legfeljebb ennyi oszlop latszik, a tobbi az "Osszes" hivatkozasra marad. */
export const MAX_OSZLOP = 5
export const MAX_OSZLOP_LINK = 8
/** Egy menupont legfeljebb ennyi kategoria-kifejezest kaphat. */
export const MAX_GYOKER = 8

/** A szerkesztheto handle-lista: vesszo vagy szokoz valasztja el, csak biztonsagos alak. */
export function handleLista(szoveg: string): string[] {
  return szoveg
    .split(/[\s,]+/)
    .filter((h) => /^[A-Za-z0-9._-]{1,200}$/.test(h) && !h.includes(".."))
    .slice(0, MAX_GYOKER)
}

const utja = (k: MenuKategoria) =>
  `/categories/${encodeURIComponent(k.handle ?? "")}`

const nevenek = (k: MenuKategoria, nevek: ReadonlyMap<string, string>) =>
  nevek.get(k.id) ?? k.name

const hasznalhato = (k: MenuKategoria) => Boolean(k.handle)

/**
 * NOT HIDDEN AND NOT EMPTY: an empty category (task t-20261226-ures-menupont) is treated like a hidden one, found but left out, and it
 * comes back by itself with its first product.
 */
const latszik = (k: MenuKategoria) => menubenLathato(k) && !k.empty

/**
 * A MENUBEN MEGJELENHET (card adf9ee85): van handle-je, es az OS kategoria-kezeloje nem vette ki a menubol (`show_in_menu: false`).
 * A KERESES a teljes fan megy (`kategoriaKeres`), igy egy rejtett kategoriat megnevezo menupont nem "nem talalt" lesz (az a
 * `/store`-ra mutatna es figyelmeztetest naplozna), hanem kimarad; a rejtett kategoria oszlopkent es linkkent sem all ki.
 */
const menuben = (k: MenuKategoria) => hasznalhato(k) && latszik(k)

/**
 * A KATEGORIA KERESESE A FA HARMADIK SZINTJEIG (barracuda es acrobot, 2026-10-20:
 * a stage-en a Technika es a Vegyszer NEM gyoker, hanem a Termekek alatt all).
 * A fa, amit a fejlec kap, gyokerekbol, azok gyerekeibol es azok gyerekeibol all
 * (`gyokerekKetSzintel`); a kereses a laposabb talalatot elonyben reszesiti.
 *
 * Egy jelolt akkor talal, ha (a fenti sorrendben probalva):
 *   1. a handle-je egyezik (ekezet- es kisbetu-fuggetlenul),
 *   2. a handle-je a megadott handle-lel kezdodik, `---` utan a szulo neve
 *      (a boltban az alkategoria handle-je "<nev>---<szulo>": `technika---termekek`),
 *   3. a megjelenitett neve egyezik.
 */
export function kategoriaKeres(
  gyokerek: readonly MenuKategoria[],
  nevek: ReadonlyMap<string, string>,
  handle: string,
): MenuKategoria | undefined {
  const k = kulcs(handle)
  const szintek: MenuKategoria[][] = [[...gyokerek]]
  szintek.push(szintek[0]!.flatMap((c) => [...(c.category_children ?? [])]))
  szintek.push(szintek[1]!.flatMap((c) => [...(c.category_children ?? [])]))
  const mind = szintek.flat().filter(hasznalhato)
  const probak: ((c: MenuKategoria) => boolean)[] = [
    (c) => kulcs(c.handle) === k,
    // a megadott kifejezes a handle ELEJE, utana nem betu es nem szam kovetkezik
    // (`technika---termekek`, `vilagitastechnika-(lampak)---termekek`,
    // `tesztek,-meres,-vezerles---termekek`, `futes/hutes---termekek`), tehat a
    // `nyomelemek` nem talalja a `nyomelemadagolok...` kategoriat
    (c) => {
      const h = kulcs(c.handle)
      return h.startsWith(k) && !/^[a-z0-9]/.test(h.slice(k.length))
    },
    (c) => kulcs(nevenek(c, nevek)) === k,
  ]
  for (const proba of probak) {
    const talalt = mind.find(proba)
    if (talalt) return talalt
  }
  return undefined
}

export function menuOszlopok(
  gyokerek: readonly MenuKategoria[],
  nevek: ReadonlyMap<string, string>,
  handlek: readonly string[],
): MenuOszlop[] {
  const forrasok: MenuKategoria[] = []
  for (const h of handlek) {
    const talalt = kategoriaKeres(gyokerek, nevek, h)
    if (talalt && !forrasok.some((f) => f.id === talalt.id))
      forrasok.push(talalt)
  }
  const lathatok = forrasok.filter(latszik)
  if (!lathatok.length) return []

  const oszlop = (k: MenuKategoria): MenuOszlop => ({
    cim: nevenek(k, nevek),
    href: utja(k),
    linkek: (k.category_children ?? [])
      .filter(menuben)
      .slice(0, MAX_OSZLOP_LINK)
      .map((g) => ({ nev: nevenek(g, nevek), href: utja(g) })),
  })

  const egyetlen = lathatok.length === 1 ? lathatok[0] : undefined
  const gyerekek = (egyetlen?.category_children ?? []).filter(menuben)
  const melyFa = gyerekek.some((g) => (g.category_children ?? []).some(menuben))
  return egyetlen && melyFa ? gyerekek.map(oszlop) : lathatok.map(oszlop)
}

/**
 * A MEGADOTT, DE A BOLTBAN NEM TALALT KATEGORIAK (menupontonkent), hogy egy
 * elgepelt vagy atnevezett handle NE TUNJON EL CSENDBEN: a fejlec ezeket
 * figyelmeztetesben naplozza, a pont pedig a teljes katalogusra (`/store`) mutat.
 */
export function feloldatlanKategoriak(
  s: Szovegek,
  gyokerek: readonly MenuKategoria[],
  nevek: ReadonlyMap<string, string>,
): { pont: number; handlek: string[] }[] {
  return MENUPONTOK.flatMap((n) => {
    if (!s.szoveg(`fejlec.${n}.felirat`)) return []
    const hianyzo = handleLista(s.szoveg(`fejlec.${n}.kategoriak`)).filter(
      (h) => !kategoriaKeres(gyokerek, nevek, h),
    )
    return hianyzo.length ? [{ pont: n, handlek: hianyzo }] : []
  })
}

export const MENUPONTOK = [1, 2, 3, 4, 5]

/**
 * A MENUPONTOK A SZERKESZTHETO SZOVEGEKBOL ES A KATEGORIAFABOL.
 *
 * Egy pont megjelenik, ha van felirata ES (van lenyiloja, vagy van cime): egy
 * felirat, ami nem visz sehova es nem nyilik, rosszabb a hianyzonal. A kartya
 * akkor all, ha van cime vagy szovege; a hivatkozasa csak felirattal es celral.
 */
export function menuPontok(
  s: Szovegek,
  gyokerek: readonly MenuKategoria[],
  nevek: ReadonlyMap<string, string>,
): MenuPont[] {
  return MENUPONTOK.flatMap((n) => {
    const felirat = s.szoveg(`fejlec.${n}.felirat`)
    if (!felirat) return []
    const osszesOszlop = menuOszlopok(
      gyokerek,
      nevek,
      handleLista(s.szoveg(`fejlec.${n}.kategoriak`)),
    )
    // legfeljebb MAX_OSZLOP oszlop latszik; a tobbi az "Osszes" hivatkozasra marad
    const oszlopok = osszesOszlop.slice(0, MAX_OSZLOP)
    const osszesFelirat = s.szoveg(`fejlec.${n}.osszes.felirat`)
    const osszesCim = s.link(`fejlec.${n}.osszes.link`)
    const osszes: MenuLink | null =
      osszesOszlop.length > MAX_OSZLOP && osszesFelirat && osszesCim
        ? { nev: osszesFelirat, href: osszesCim.href }
        : null
    const handlek = handleLista(s.szoveg(`fejlec.${n}.kategoriak`))
    // egy megadott, de a boltban nem talalt kategoria NEM viszi el a fopontot:
    // a teljes katalogusra mutat (es a fejlec naploz, `feloldatlanKategoriak`)
    // minden megnevezett kategoria megvan a boltban, de az OS mind kivette a menubol vagy ures: a pont kimarad (sajat linkje csak a kifejezett `link`)
    const mindRejtett =
      handlek.length > 0 &&
      handlek.every((h) => {
        const k = kategoriaKeres(gyokerek, nevek, h)
        return k !== undefined && !latszik(k)
      })
    const cim =
      s.link(`fejlec.${n}.link`) ??
      (!oszlopok.length && handlek.length && !mindRejtett
        ? { href: "/store", kulso: false }
        : null)
    if (!oszlopok.length && !cim) return []
    const kcim = s.szoveg(`fejlec.${n}.kartya.cim`)
    const kszoveg = s.szoveg(`fejlec.${n}.kartya.szoveg`)
    const kfelirat = s.szoveg(`fejlec.${n}.kartya.felirat`)
    const khref = s.link(`fejlec.${n}.kartya.link`)
    const kartya: MenuKartya | null =
      oszlopok.length && (kcim || kszoveg)
        ? {
            cim: kcim,
            szoveg: kszoveg,
            felirat: khref && kfelirat ? kfelirat : "",
            href: khref && kfelirat ? khref.href : null,
            minta: s.minta(`fejlec.${n}.kartya.szoveg`),
          }
        : null
    return [{ felirat, href: cim ? cim.href : null, osszes, oszlopok, kartya }]
  })
}

/**
 * A MENUPONT CELJA: a sajat cime, ha nincs, az elso oszlope, az "osszes" linkje, vegul a teljes katalogus. A kategoria-sor es a telefonos panel ugyanezt hasznalja, hogy a ketto ne terjen el.
 */
export function pontCel(pont: MenuPont): string {
  return pont.href ?? pont.oszlopok[0]?.href ?? pont.osszes?.href ?? "/store"
}
