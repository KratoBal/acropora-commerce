import type { KosarJovairassal } from "./ajandekkartya"
import { pontJovairas } from "./husegpont"
import { dijSor } from "./rendeles-reszletek"

/**
 * A KOSÁR ÖSSZEGEI, EGY HELYEN (cartTotalsView). A kosár oldal összegzése és a
 * pénztár oldalsávja ugyanazt a bruttó számolást használja, nem két példányt:
 * ha az egyik elcsúszik, a vevő két különböző számot lát ugyanarra a kosárra.
 *
 * A számolás indoka (mért számokkal) a `CartTotals` komponens fejlécében és a
 * spec-jében áll; itt csak a szabály van:
 *
 * - a részösszeg a tételek BRUTTÓ összege KEDVEZMÉNY ELŐTT (`original_item_total`), a kedvezmény sora is bruttó: a kettő
 *   különbsége a fizetendő része (mérve a teszt boltban 2026-12-25: 8 000 Ft-os tétel 10%-os kuponnal „7 830 és -630” volt),
 * - a szállítás is bruttó (nettó + adó), és KEDVEZMÉNY ELŐTTI: a szállítási kedvezmény (ingyenes szállítású kupon) külön sor,
 *   nem a szállítás sorát viszi le (card 2cc0fb18, mérve a teszt boltban 2026-12-12: "Szállítás 905,38, Kedvezmény 906" olvasható
 *   volt "1 150 és -1 150" helyett),
 * - az áfa INFORMÁCIÓS sor ("ebből"), nem összeadandó tétel,
 * - az ajándékkártya (kosár-jóváírás, `credit_line_total`) fizetőeszköz: külön sor, a `total` már nélküle áll; a hűségpont ugyanilyen
 *   jóváírás, saját sorral (`points`), és a kettő együtt a `credit_line_total`,
 * - a fizetendő mindig a `total`,
 * - az utánvét kezelési díja NEM tétel a vevő szemében (Balázs, 2026-12-14, 0a1b0ee6): az adatban tétel-sor (a számla
 *   saját díjsora miatt), de a részösszegből kijön, és külön sorban áll (`codFee`), ugyanúgy, mint a rendelés-részleteken
 *   (`dijSor`).
 *
 * A hiányzó adó-érték nem nulla, de a kiírás nem tud mást tenni, mint a nettót
 * mutatni; a `?? 0` ezt mondja ki, a spec rögzíti.
 */
export type KosarOsszegekBemenet = {
  total?: number | null
  tax_total?: number | null
  currency_code: string
  item_subtotal?: number | null
  item_tax_total?: number | null
  /** a tételek bruttó összege a kedvezmény ELŐTT és UTÁN */
  original_item_total?: number | null
  item_total?: number | null
  shipping_subtotal?: number | null
  shipping_tax_total?: number | null
  /** a szállítás a kedvezmény UTÁN (bruttó), és a kedvezmény ELŐTTI bruttó és nettó összege */
  shipping_total?: number | null
  original_shipping_total?: number | null
  original_shipping_subtotal?: number | null
  discount_subtotal?: number | null
  credit_line_total?: number | null
  /** a jóváírás sorai: ezekből látszik, mennyi a pont; nélkülük az egész az ajándékkártyáé */
  credit_lines?: KosarJovairassal["credit_lines"]
  /** a tételek: a díj-sor (`dijSor`) bruttó összege kijön a részösszegből; nélkülük a díj a részösszegben marad */
  items?:
    | { metadata?: Record<string, unknown> | null; total?: number | null }[]
    | null
}

export type KosarOsszegek = {
  currencyCode: string
  /** a tételek bruttó összege */
  itemGross: number
  /** a szállítás bruttó összege a kedvezmény ELŐTT */
  shippingGross: number
  /** a szállítási kedvezmény bruttó összege (ingyenes szállítású kupon), 0 ha nincs */
  shippingDiscount: number
  /** a tételek kedvezménye, 0 ha nincs (a szállítási kedvezmény nélkül) */
  discount: number
  /** az utánvét kezelési díja (bruttó), 0 ha nincs: külön sor, nem a részösszeg része */
  codFee: number
  /** az ajándékkártyával fizetett rész, 0 ha nincs */
  giftCard: number
  /** a hűségponttal fizetett rész, 0 ha nincs */
  points: number
  /** az áfa összege, 0 ha nincs */
  tax: number
  /** a fizetendő */
  total: number
}

/** A forint (és minden tizedesjegy nélküli pénz) kerekítési zaja ne jelenjen meg: két tizedesre. */
const tiszta = (value: number) => Math.round(value * 100) / 100

/**
 * A tételek bruttó összege a kedvezmény ELŐTT. A Medusa `item_subtotal`-ja a kedvezmény előtti nettó, az `item_tax_total`-ja
 * viszont a kedvezmény UTÁNI adó, tehát a kettő összege kuponnal sehol nem szereplő szám; az `original_item_total` a sorok
 * kedvezmény előtti bruttó összege (a sorok maguk a kedvezmény utáni árat írják, a különbség a „Kedvezmény" sor). Ha a válasz
 * nem hozza, marad a nettó + adó (kupon nélkül ugyanaz).
 */
export function tetelekBrutto(totals: {
  original_item_total?: number | null
  item_subtotal?: number | null
  item_tax_total?: number | null
}): number {
  return (
    totals.original_item_total ??
    (totals.item_subtotal ?? 0) + (totals.item_tax_total ?? 0)
  )
}

export function kosarOsszegek(totals: KosarOsszegekBemenet): KosarOsszegek {
  // a kedvezmény ELŐTTI szállítás: ha a Medusa megadja, az (bruttó); különben a nettó + adó, ahogy eddig
  const shippingGross =
    totals.original_shipping_total ??
    (totals.shipping_subtotal ?? 0) + (totals.shipping_tax_total ?? 0)
  const shippingDiscount =
    totals.original_shipping_total != null && totals.shipping_total != null
      ? Math.max(
          0,
          tiszta(totals.original_shipping_total - totals.shipping_total),
        )
      : 0
  // a `discount_subtotal` NETTÓ és a szállítási kedvezmény nettóját is tartalmazza: az a szállítási sor arányával
  // (nettó / bruttó) vonódik ki, hogy a tételek kedvezménye ne duplázódjon a külön sorral
  const shippingDiscountNet =
    shippingDiscount > 0 &&
    totals.original_shipping_subtotal != null &&
    shippingGross > 0
      ? (shippingDiscount * totals.original_shipping_subtotal) / shippingGross
      : 0
  const codFee = tiszta(
    (totals.items ?? [])
      .filter((item) => dijSor(item))
      .reduce((sum, item) => sum + (item.total ?? 0), 0),
  )
  const points = pontJovairas(totals)?.osszeg ?? 0
  return {
    currencyCode: totals.currency_code,
    itemGross: tiszta(tetelekBrutto(totals) - codFee),
    codFee,
    shippingGross,
    shippingDiscount,
    discount: Math.max(
      0,
      tiszta(
        totals.original_item_total != null && totals.item_total != null
          ? totals.original_item_total - totals.item_total
          : (totals.discount_subtotal ?? 0) - shippingDiscountNet,
      ),
    ),
    giftCard: tiszta((totals.credit_line_total ?? 0) - points),
    points,
    tax: totals.tax_total ?? 0,
    total: totals.total ?? 0,
  }
}
