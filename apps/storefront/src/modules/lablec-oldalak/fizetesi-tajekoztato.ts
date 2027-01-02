/**
 * A FIZETES OLDAL SZOVEG-JAVASLATA (commerce-fizetes-javaslat; acrobot 71864, 2026-12-14): a regi bolt 2026-09-02-i szovege (`regi-bolt-szovegek.ts`) helyett a MOSTANI valodi beallitasokbol. A `MintaJelzo` cimke es a kapu-sor a nyitas elott
 * kerult le (`minta-allapot.ts`); a szoveget a beallitasokkal 2027-01-01-en vetettuk ossze. Kitalalt felar nincs: ami szam, az a bolt beallitasaibol jon (a szallitasi dijak es az utanvet dija a `/store/shipping-lines` valaszabol), ami nincs
 * dontve, az NINCS az oldalon (a PR leirasa felsorolja).
 *
 * A FORRASOK, MODONKENT:
 *  - atvetel / fizetesi mod parositas: a `shipping_payment_rule` tabla MOSTANI sorai, a backendtol (`/store/shipping-lines` `payment_roles`, `loadShippingRolePayments`; barracuda 71866): az Admin valtoztatasa az oldalon is megjelenik, a lap
 *    nem tart szamon sajat listat. Kiindulo allapot (SHIPPING_PAYMENT_RULE_SEED): bolti atvetel = kartya, fizetes az uzletben, elore utalas (nincs utanvet); GLS, Foxpost, nehez aru = kartya, utanvet, elore utalas. Ami nincs a valaszban, azt az oldal nem allitja
 *    (nincs fizetesi-mod sor, nincs mod-leiras). Az MPL csomagautomata zarva van, azt az oldal nem emliti.
 *  - bankkartya online: a Stripe (Balazs: "CSAK Stripe, a SimplePay kikerul", 2026-10-27, msg 1556600276499308556); az elfogadott kartyak a lablec fizetesi logoi (Google Pay, Apple Pay, Mastercard, Maestro, Visa).
 *  - fizetes az uzletben: a regi oldal szovege ("Keszpenzzel vagy bankkartyaval uzletunkben").
 *  - elore utalas: Balazs, 2026-10-06 16:31 UTC ("Elore utalas kell. Leadja a rendelest es mi kuldjuk neki gombbal a dijbekerot"), kartya bb3a6bd5.
 *  - utanvet: a regi oldal szovege a fizetesi helyekrol (GLS futar, GLS csomagpont, Foxpost automata); a GLS csomagpontnal a fizetes modja a valasztott pont szerint valtozik (acrobot 85097); a felar a `cash_on_delivery_fee_huf` beallitas.
 *  - vegyes kosar: a kosar sajat mondata (`cartPage.splitPayNone`, a ketto-rendeles tajekoztato).
 */
export type AtvetelSzerep =
  | "PICKUP"
  | "GLS_NORMAL"
  | "FOXPOST"
  | "GLS_HEAVY"
  | "MPL_HOME"
  | "MPL_POSTAPONT"
export type FizetesKulcs = "kartya" | "uzlet" | "utalas" | "utanvet"

export type AtvetelFizetes = {
  szerep: AtvetelSzerep
  nev: string
  megjegyzes?: string
  /** The shop's options behind the role (`offered_modes` of `/store/shipping-lines`), each with its own name, where one row stands for more than one. */
  opciok?: readonly { kod: string; nev: string }[]
}

/** The shop's payment role (the rule table) to the page's key; a role the page does not know is not listed. */
export const FIZETESI_SZEREP_KULCS: Record<string, FizetesKulcs> = {
  ONLINE_CARD: "kartya",
  PAY_AT_STORE: "uzlet",
  BANK_TRANSFER: "utalas",
  COD: "utanvet",
}

export const FIZETES_CIM_ATVETELI_MODOK = "Fizetés az átvételi mód szerint"
export const FIZETES_BEVEZETO =
  "A kosárban az átvételi módhoz tartozó fizetési módok közül választasz. Az élő állatot csak személyesen, az üzletünkben adjuk át."

export const ATVETELI_MODOK: readonly AtvetelFizetes[] = [
  {
    szerep: "PICKUP",
    nev: "Személyes átvétel az üzletünkben",
    megjegyzes: "Élő állatot csak így adunk át.",
  },
  {
    szerep: "GLS_NORMAL",
    nev: "GLS házhozszállítás és csomagpont",
    // the checkout's own names (`modeGlsHome`, `modeGlsPoint`)
    opciok: [
      { kod: "GLS_HOME", nev: "GLS házhozszállítás" },
      { kod: "GLS_POINT", nev: "GLS csomagpont" },
    ],
  },
  {
    szerep: "FOXPOST",
    nev: "Foxpost csomagautomata",
  },
  {
    szerep: "GLS_HEAVY",
    nev: "Nehéz áru GLS-szel (nagy súlyú termékek)",
  },
  // the payment methods come from the rule table, as for every row
  {
    szerep: "MPL_HOME",
    nev: "MPL házhozszállítás",
  },
  {
    szerep: "MPL_POSTAPONT",
    nev: "Átvétel postán vagy MPL Postaponton",
  },
]

export const UTANVET_ELEJE = "A csomag átvételekor fizeted"

export type UtanvetHely = {
  /** Where, as the page's sentence says it. */
  hol: string
  /** Where, as the search description says it. */
  roviden: string
  /** What can be paid there: cash or card, a card only, or what the chosen point itself accepts (GLS points differ). */
  fizet: "mindketto" | "kartya" | "pontfuggo"
  /** The shop's options delivering there, with their role in the rule table. */
  opciok: readonly { kod: string; szerep: AtvetelSzerep }[]
}

/** The places of the cash-on-delivery sentence, in its order; `utanvetLeiras` (fizetes-modok.ts) puts the sentence together from the ones on offer. */
export const UTANVET_HELYEK: readonly UtanvetHely[] = [
  {
    hol: "a GLS futárnál",
    roviden: "futárnál",
    fizet: "mindketto",
    opciok: [
      { kod: "GLS_HOME", szerep: "GLS_NORMAL" },
      { kod: "GLS_HEAVY_HOME", szerep: "GLS_HEAVY" },
    ],
  },
  {
    hol: "a GLS csomagponton",
    roviden: "csomagponton",
    // a GLS point takes cash, a card, or both (acrobot 85097)
    fizet: "pontfuggo",
    opciok: [
      { kod: "GLS_POINT", szerep: "GLS_NORMAL" },
      { kod: "GLS_HEAVY_POINT", szerep: "GLS_HEAVY" },
    ],
  },
  {
    hol: "a Foxpost csomagautomatánál",
    roviden: "automatánál",
    fizet: "kartya",
    opciok: [{ kod: "FOXPOST", szerep: "FOXPOST" }],
  },
]

export const FIZETESI_MODOK_LEIRAS: Record<
  FizetesKulcs,
  {
    nev: string
    /** Absent where the shop decides it (`utanvetLeiras`). */ leiras?: string
  }
> = {
  kartya: {
    nev: "Bankkártya online",
    leiras:
      "A rendelés leadásakor, a pénztárban, a Stripe biztonságos fizetési rendszerén keresztül. Elfogadott: Visa, Mastercard, Maestro, Apple Pay és Google Pay.",
  },
  uzlet: {
    nev: "Fizetés az üzletben",
    leiras: "Készpénzzel vagy bankkártyával, átvételkor, az üzletünkben.",
  },
  utalas: {
    nev: "Előre utalás",
    leiras: "Leadod a rendelést, mi díjbekérőt küldünk, és azt utalod át.",
  },
  utanvet: {
    nev: "Utánvét",
  },
}

export const VEGYES_KOSAR_CIM = "Élő állat és szállítandó termék egy kosárban"
const VEGYES_KOSAR_ELEJE =
  "Ha a kosarad élő állatot és szállítandó terméket is tartalmaz, két rendelés lesz belőle."
const VEGYES_KOSAR_KARTYA = "Kártyával a két rendelést egy fizetéssel rendezed;"
const VEGYES_KOSAR_UTANVET =
  "utánvétnél a kiszállított rendelést átvételkor, az élő állatot a boltban fizeted."

/**
 * THE MIXED-CART PARAGRAPH (acrobot 77636): the card sentence is true only where the checkout offers card to a mixed cart (`mixed_cart_card` of `/store/shipping-lines`: Stripe with the
 * mixed-cart switch on). Without it the paragraph keeps the approved wording of the rest (the two orders, the cash-on-delivery sentence), only the card sentence is left out; no new wording.
 * `kartya` is `true` only on the backend's yes: absent or false never promises the single card payment.
 */
export const vegyesKosarSzoveg = (kartya: boolean): string =>
  kartya
    ? `${VEGYES_KOSAR_ELEJE} ${VEGYES_KOSAR_KARTYA} ${VEGYES_KOSAR_UTANVET}`
    : `${VEGYES_KOSAR_ELEJE} ${VEGYES_KOSAR_UTANVET.charAt(0).toUpperCase()}${VEGYES_KOSAR_UTANVET.slice(1)}`
