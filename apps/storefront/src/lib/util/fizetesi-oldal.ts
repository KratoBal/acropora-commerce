import { translator, type Translate } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import { teljesNev } from "@lib/util/penztar-cim"
import { dijSor } from "@lib/util/rendeles-reszletek"
import { SHOP_ADDRESS } from "@modules/cart/components/pickup-notice/pickup-notice"

/**
 * A FIZETESI OLDAL ADATAI (Figma 209:3 / 209:133), a kosarbol, tiszta
 * fuggvenyekben, hogy a szoveg merheto legyen. Semmit nem talal ki: ami a
 * kosarban nincs (pl. a Figma "Normál / Nagyméretű" csoportjai, mert nalunk
 * egy szallitott kosarnak EGY szallitasi modja van), az nem jelenik meg.
 */

type Cim =
  | {
      first_name?: string | null
      last_name?: string | null
      company?: string | null
      address_1?: string | null
      address_2?: string | null
      postal_code?: string | null
      city?: string | null
      phone?: string | null
    }
  | null
  | undefined

type Tetel = {
  id: string
  title?: string | null
  product_title?: string | null
  quantity?: number | null
  total?: number | null
  metadata?: Record<string, unknown> | null
}

type Kosar = {
  email?: string | null
  items?: Tetel[] | null
  shipping_address?: Cim
  billing_address?: Cim
  shipping_methods?:
    | {
        name?: string | null
        amount?: number | null
        total?: number | null
        data?: Record<string, unknown> | null
      }[]
    | null
}

// a Figma es a mai cim-osszegzo sorrendje: "Balázs Kratochwill"
const nev = (cim: Cim, locale: Locale) =>
  teljesNev(cim?.first_name, cim?.last_name, locale)

export const cimSor = (cim: Cim) =>
  [
    [cim?.postal_code, cim?.city].filter(Boolean).join(" "),
    [cim?.address_1, cim?.address_2].filter(Boolean).join(", "),
  ]
    .filter(Boolean)
    .join(", ")

/** "Rendelési adatok": kapcsolattartas es szamlazas. */
export function rendelesiAdatok(kosar: Kosar, locale: Locale = "hu") {
  const szallitas = kosar.shipping_address
  const szamlazas = kosar.billing_address ?? szallitas
  return {
    kapcsolat: {
      nev: nev(szallitas, locale),
      elerhetoseg: [kosar.email, szallitas?.phone].filter(Boolean).join(" · "),
    },
    szamlazas: {
      nev: szamlazas?.company?.trim() || nev(szamlazas, locale),
      cim: cimSor(szamlazas),
    },
  }
}

/** A no-break space before the number: the 2 of "× 2" must not stand alone in the next line. */
export const tetelSor = (tetel: Tetel) => {
  const cim = tetel.product_title ?? tetel.title ?? ""
  return (tetel.quantity ?? 1) > 1 ? `${cim} ×\u00a0${tetel.quantity}` : cim
}

export type SzallitasiCsoport = {
  cimke: string
  mod: string
  osszeg: number
  tetelek: string[]
  hova: string
}

/**
 * "Szállítások": a kiszallitando resz a kosar szallitasi modjaval, es
 * vegyes kosarnal az elo allatos resz szemelyes atvetellel (a split-sorok
 * azonositoi a hattertol jonnek: `split_line_ids`).
 *
 * SZEMELYES ATVETELNEL (`szemelyesAtvetel`: a kosar szallitasi modja `pickup` tipusu, acrobot 49701) a csoport cimkeje
 * "Atvetel", nem "Kiszallitas", es a hova a bolt cime, nem a vevo hazcime.
 */
export function szallitasiCsoportok(
  kosar: Kosar,
  boltiTetelek: ReadonlySet<string>,
  t: Translate = translator("hu"),
  szemelyesAtvetel = false,
  /** Egy csoportnal is "1." elol: a regi oldal igy ir; az A v2 egy csoportnal szam nelkul (Picasso 73067: a szam csak ket csoportnal jelent valamit). */
  egyCsoportnalSzam = true,
): SzallitasiCsoport[] {
  const mod = kosar.shipping_methods?.at(-1)
  // the cash-on-delivery fee line is no item to deliver (0a1b0ee6): it is not listed in a group
  const tetelek = (kosar.items ?? []).filter((tetel) => !dijSor(tetel))
  const pont = (kulcs: string) => {
    const p = mod?.data?.[kulcs] as
      { name?: string; address?: string } | undefined
    return p?.name ? [p.name, p.address].filter(Boolean).join(" · ") : ""
  }
  const csoportok: SzallitasiCsoport[] = []
  const szallitott = tetelek.filter((t) => !boltiTetelek.has(t.id))
  if (mod && szallitott.length) {
    csoportok.push({
      cimke: t(
        szemelyesAtvetel
          ? "checkoutPayment.groupPickup"
          : "checkoutPayment.groupDelivery",
      ),
      /*
        SZEMELYES ATVETELNEL A BOLT NEVE, NEM AZ OPCIO NEVE (acrobot 56833, a teszt kirakat 2026-11-19-i kepe: "Bolti átvétel ·
        Ingyenes" allt itt). Ugyanaz a szotar-kulcs, mint a szallitasi lepes uzlet-kartyajan (#792) es a visszaigazolon; a cim
        itt is a `SHOP_ADDRESS`, tehat a csoport egy uzletet feltetelez, mint a kartya egy atveteli helynel.
      */
      mod: szemelyesAtvetel ? t("orderConfirmed.shopName") : (mod.name ?? ""),
      osszeg: Number(mod.total ?? mod.amount ?? 0),
      tetelek: szallitott.map(tetelSor),
      hova: szemelyesAtvetel
        ? SHOP_ADDRESS
        : pont("foxpost_pickup_point") ||
          pont("gls_pickup_point") ||
          pont("mpl_pickup_point") ||
          cimSor(kosar.shipping_address),
    })
  }
  const bolti = tetelek.filter((t) => boltiTetelek.has(t.id))
  if (bolti.length) {
    csoportok.push({
      cimke: t("checkoutPayment.groupLive"),
      mod: t("checkoutPayment.groupStore"),
      osszeg: 0,
      tetelek: bolti.map(tetelSor),
      hova: SHOP_ADDRESS,
    })
  }
  if (csoportok.length === 1 && !egyCsoportnalSzam) return csoportok
  return csoportok.map((cs, i) => ({ ...cs, cimke: `${i + 1}. ${cs.cimke}` }))
}
