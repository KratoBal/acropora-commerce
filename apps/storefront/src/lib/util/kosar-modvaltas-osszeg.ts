import type { KosarOsszegek } from "./kosar-osszegek"

/**
 * A KOSAR LAPON VALASZTOTT SZALLITASI MOD ARA AZ OSSZEGZESBEN (Balazs 2026-12-17 08:57, acrobot 75900/75901: "ha valtoztatok mondjuk szemelyes atvetelre, nem szamolja at az arat"). A kosar lap valasztoja csak
 * emlekezet (`szallitas-eloval`): a kosarban allo szallitasi mod (peldaul a penztarbol visszalepve a korabbi GLS) nem az, amit a vevo most kivalasztott, de az osszegzes eddig EZT szamolta
 * (Szallitas 3 500 Ft, Fizetendo 38 490 Ft egy "Atvetel uzletben" kijeloles mellett). Amig a valaszto latszik (a mod nincs megerositve), az osszegzes a KIVALASZTOTT sor dijat szamolja, a kosarban allo modet NEM:
 * nincs kivalasztott sor (vagy a dija ismeretlen): szallitas nelkul, a vevo nem fizet olyat, amit nem valasztott.
 *
 * - `dij`: a kivalasztott sor bruttó dija (0: ingyenes, bolti atvetel), vagy `null`, ha nincs ilyen sor vagy ismeretlen;
 * - ingyenes szallitasu kupon (`shippingDiscount` > 0): a kedvezmeny a valasztott sor teljes dijat viszi le, mint a kosar modjat;
 * - az afa: a kosar sajat modjanak adoja kivonodik, a valasztott soe hozzaadodik a kosar sajat kulcsaval; ha a kulcs nem ismert, az afa sor valtozatlan marad (nem talalunk ki szamot).
 */
export function modvaltasOsszeg(
  o: KosarOsszegek,
  {
    kosarbanVanMod,
    kosarModAfa,
    afaKulcs,
    dij,
  }: {
    /** a kosarban all-e szallitasi mod (a bruttó dija az `o.shippingGross`) */
    kosarbanVanMod: boolean
    /** a kosar modjanak adoja (bruttó szallitas ado, a kedvezmeny UTAN) */
    kosarModAfa: number
    /** az afa kulcsa tort alakban (0,27), vagy `null`, ha nem ismert */
    afaKulcs: number | null
    dij: number | null
  },
): KosarOsszegek {
  const kosarModUtan = kosarbanVanMod ? o.shippingGross - o.shippingDiscount : 0
  const uj = dij ?? 0
  const kedvezmeny = o.shippingDiscount > 0 ? uj : 0
  const utan = uj - kedvezmeny
  // NEM kerekitjuk: a Medusa a kosar adojat tortreszekkel szamolja (a pénztar ÁFA-ja ugyanabbol), a kerekitett resz fél forint elteres lenne a kiirt sorban (a teszten mert: 4 581 a 4 581,5 helyett)
  const afaUj = afaKulcs === null ? 0 : (utan * afaKulcs) / (1 + afaKulcs)
  return {
    ...o,
    shippingGross: uj,
    shippingDiscount: kedvezmeny,
    tax:
      afaKulcs === null
        ? o.tax
        : o.tax - (kosarbanVanMod ? kosarModAfa : 0) + afaUj,
    total: o.total - kosarModUtan + utan,
  }
}

/**
 * THE CASH-ON-DELIVERY FEE GOES WITH THE SHIPPING (acrobot 81171, 2026-12-24). While the cart page does not count the cart's
 * shipping method ("A pénztárban választod": no method, or one the customer has not confirmed here), it does not count the fee
 * that came with that method either: the fee row goes, and its gross and its VAT leave the total and the VAT row. The fee stays
 * a line of the cart: in the checkout the payment choice stands, and the fee is shown and counted there as before.
 *
 * `dijAfa`: the VAT of the fee line(s).
 */
export function utanvetDijNelkul(
  o: KosarOsszegek,
  dijAfa: number,
): KosarOsszegek {
  if (!o.codFee) return o
  return {
    ...o,
    codFee: 0,
    tax: o.tax - dijAfa,
    total: o.total - o.codFee,
  }
}

/**
 * THE TOTAL NEVER GOES BELOW ZERO (barracuda, #1243). The backend applies a gift card up to the cart's total, with the shipping and
 * the fee of the method on the cart; when this page takes those out, the card can be more than what is left. The card row then shows
 * only what it uses, and Fizetendő is zero. Run it LAST, after every substitution.
 */
export function nemMegyNullaAla(o: KosarOsszegek): KosarOsszegek {
  if (o.total >= 0) return o
  // a card and the points never stand on one cart: what is too much comes off the one that is there
  const giftCard = Math.max(0, o.giftCard + o.total)
  const points = Math.max(0, o.points + Math.min(0, o.giftCard + o.total))
  return { ...o, giftCard, points, total: 0 }
}

/**
 * Az afa kulcsa a kosarbol: a kosar sajat szallitasabol, ha van, kulonben a tetelekbol, ha egyforma a kulcsuk; `null`, ha nem egyertelmu.
 * A `subtotal` mezok a KEDVEZMENY ELOTTI netto, ezert az ado is az elotti (`original_..._tax_total`): kuponnal a kettot keverve a
 * 27 szazalek helyett 22,95 (15%-os kupon) vagy ingyenes szallitasnal 0 jott ki, es az "ebbol afa" sor hibas lett.
 */
export function kosarAfaKulcs(k: {
  item_subtotal?: number | null
  item_tax_total?: number | null
  shipping_subtotal?: number | null
  shipping_tax_total?: number | null
  original_item_tax_total?: number | null
  original_shipping_tax_total?: number | null
}): number | null {
  const sz = k.shipping_subtotal ?? 0
  if (sz > 0)
    return (k.original_shipping_tax_total ?? k.shipping_tax_total ?? 0) / sz
  const t = k.item_subtotal ?? 0
  if (t <= 0) return null
  const kulcs = (k.original_item_tax_total ?? k.item_tax_total ?? 0) / t
  // egyforma kulcs: egesz szazalek kozeli (a kerekites zaja nem szamit); kevert kosarnal a tetelek aranya nem egesz
  return Math.abs(kulcs * 100 - Math.round(kulcs * 100)) < 0.3 ? kulcs : null
}
