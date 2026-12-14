/**
 * A FIZETES OLDAL SZOVEG-JAVASLATA (commerce-fizetes-javaslat; acrobot 71864, 2026-12-14): a regi bolt 2026-09-02-i szovege (`regi-bolt-szovegek.ts`) helyett a MOSTANI valodi beallitasokbol. Luca/Balazs hagyja jova az elesites elott: addig
 * az oldal a `MintaJelzo` cimket viseli, es a kapu (`/api/health/lablec-szovegek`) szamolja. Kitalalt felar nincs: ami szam, az a bolt beallitasaibol jon (a szallitasi dijak es az utanvet dija a `/store/shipping-lines` valaszabol), ami nincs
 * dontve, az NINCS az oldalon (a PR leirasa felsorolja).
 *
 * A FORRASOK, MODONKENT:
 *  - atvetel / fizetesi mod parositas: a `shipping_payment_rule` tabla kiindulo sorai (`SHIPPING_PAYMENT_RULE_SEED`, backend `workflows/utils/shipping-payment-rules.ts`): bolti atvetel = kartya, fizetes az uzletben, elore utalas (nincs utanvet);
 *    GLS, Foxpost, nehez aru = kartya, utanvet, elore utalas. Az Admin ezt valtoztathatja: a lap a kiindulo allapotot irja le (az MPL-modok meg nincsenek kinalva, azokat az oldal nem emliti).
 *  - bankkartya online: a Stripe (Balazs: "CSAK Stripe, a SimplePay kikerul", 2026-10-27, msg 1556600276499308556); az elfogadott kartyak a lablec fizetesi logoi (Google Pay, Apple Pay, Mastercard, Maestro, Visa).
 *  - fizetes az uzletben: a regi oldal szovege ("Keszpenzzel vagy bankkartyaval uzletunkben").
 *  - elore utalas: Balazs, 2026-10-06 16:31 UTC ("Elore utalas kell. Leadja a rendelest es mi kuldjuk neki gombbal a dijbekerot"), kartya bb3a6bd5.
 *  - utanvet: a regi oldal szovege a fizetesi helyekrol (GLS futar, GLS csomagpont, Foxpost automata); a felar a `cash_on_delivery_fee_huf` beallitas.
 *  - vegyes kosar: a kosar sajat mondata (`cartPage.splitPayNone`, a ketto-rendeles tajekoztato).
 */
export type AtvetelSzerep = "PICKUP" | "GLS_NORMAL" | "FOXPOST" | "GLS_HEAVY"
export type FizetesKulcs = "kartya" | "uzlet" | "utalas" | "utanvet"

export type AtvetelFizetes = {
  szerep: AtvetelSzerep
  nev: string
  megjegyzes?: string
  fizetes: readonly FizetesKulcs[]
}

export const FIZETES_CIM_ATVETELI_MODOK = "Fizetés az átvételi mód szerint"
export const FIZETES_BEVEZETO =
  "A kosárban az átvételi módhoz tartozó fizetési módok közül választasz. Az élő állatot csak személyesen, az üzletünkben adjuk át."

export const ATVETELI_MODOK: readonly AtvetelFizetes[] = [
  {
    szerep: "PICKUP",
    nev: "Személyes átvétel az üzletünkben",
    megjegyzes: "Élő állatot csak így adunk át.",
    fizetes: ["kartya", "uzlet", "utalas"],
  },
  {
    szerep: "GLS_NORMAL",
    nev: "GLS házhozszállítás és csomagpont",
    fizetes: ["kartya", "utanvet", "utalas"],
  },
  {
    szerep: "FOXPOST",
    nev: "Foxpost csomagautomata",
    fizetes: ["kartya", "utanvet", "utalas"],
  },
  {
    szerep: "GLS_HEAVY",
    nev: "Nehéz áru GLS-szel (20 kg felett)",
    fizetes: ["kartya", "utanvet", "utalas"],
  },
]

export const FIZETESI_MODOK_LEIRAS: Record<
  FizetesKulcs,
  { nev: string; leiras: string }
> = {
  kartya: {
    nev: "Bankkártya online",
    leiras:
      "A rendelés leadásakor, a Stripe biztonságos fizetési oldalán. Elfogadott: Visa, Mastercard, Maestro, Apple Pay és Google Pay.",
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
    leiras:
      "A csomag átvételekor fizeted: a GLS futárnál bankkártyával vagy készpénzzel, a GLS csomagponton, a Foxpost csomagautomatánál bankkártyával.",
  },
}

export const VEGYES_KOSAR_CIM = "Élő állat és szállítandó termék egy kosárban"
export const VEGYES_KOSAR_SZOVEG =
  "Ha a kosarad élő állatot és szállítandó terméket is tartalmaz, két rendelés lesz belőle. Kártyával a két rendelést egy fizetéssel rendezed; utánvétnél a kiszállított rendelést átvételkor, az élő állatot a boltban fizeted."
