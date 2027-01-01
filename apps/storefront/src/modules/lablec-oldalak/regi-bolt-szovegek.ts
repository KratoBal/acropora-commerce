import type { ProductShippingRole } from "@lib/data/product-shipping"

/**
 * A REGI BOLT SZALLITAS OLDALANAK SZOVEGE, SZO SZERINT (a Fizetes oldal szovege 2026-12-14 ota a mostani beallitasokbol jon: `fizetesi-tajekoztato.ts`; a regi fizetesi modok soraibol a kartya- es utanvet-leirasok szovegei atkerultek oda)
 * (commerce-audit-p1, lablec, acrobot 2026-10-27 19:26 UTC: "a regi bolt MAI
 * szovege atveve szo szerint ... uj szoveget nem irunk").
 *
 * FORRAS: a regi bolt `shop_contact.php` oldala (Szallitasi modok es Fizetesi
 * modok szakasz), a tarolt pillanatkep 2026-09-02-i allapota
 * (`exchange/bolti-statikus-lapok-2026-09-02/shop_contact.php_tab_shipping.html`
 * es `..._tab_payment.html`). A szoveget a HTML-bol programmal vettem ki, nem
 * gepeltem. A MAI BOLT ELTERHET A PILLANATKEPTOL; az ismert eltereseket (arak,
 * szolgaltatok) a PR leirasa listazza, a szoveget itt nem javitottam.
 *
 * A SZO SZERINTI ATVETELTOL KET ELTERES VAN. A Foxpost kiszallitasi ideje "1–2 munkanap" (a regi oldalon "1 munkanap"): a penztar is ezt
 * irja (Luca keresere, kartya 7043f17b). A masik (acrobot 2026-10-27 19:57 UTC,
 * Balazs: "CSAK Stripe, a SimplePay kikerul", msg 1556600276499308556): a
 * "Kedvezményes SIMPLEPAY Bankkártyás fizetés (-2% kedvezmény)" sor es a hozza
 * tartozo "Vásárló tájékoztató" link NINCS itt, mert az uj bolt nem kinal
 * SimplePay-t es 2% kedvezmenyt: a sor a vevot felrevezetne. Minden mas a regi
 * oldal szovege. A tobbi tartalmi eltereshez (arak, kuszobok, nehez aru) lasd
 * `minta-allapot.ts`.
 *
 * AZ ARAK ES A HATAROK NEM ITT ALLNAK (2026-12-28, acrobot 83662): a lap a bolt beallitasaibol veszi oket (`szallitas-lap.tsx`), mint a Fizetes oldal; begepelve
 * egy Adminban atirt ar vagy egy kikapcsolt mod utan a lap hamisat mondana. Itt a nevek es a leirasok allnak.
 *
 * NEM VETTEM ATT: a szallito- es fizetesi logok (azok a regi bolt hosztjara
 * mutatnak, amit az elesitesi kapu tilt). A tabla-fejlecek es a feliratok a
 * regi oldaleval egyeznek.
 */
export type Reszlet = string | { link: string; href: string }

export type SzallitasiMod = {
  /** The shop's own name of the option (`offered_modes` of `/store/shipping-lines`): the page shows the mode only while the checkout offers it. */
  mod: string
  /** The role its fee line carries; the shop pickup has none, it is free. */
  szerep: ProductShippingRole | null
  nev: string
  /** A mod leirasa, ha a regi oldalon van; a link a regi oldal linkje. */
  leiras?: readonly Reszlet[]
}

export const SZALLITASI_MODOK_CIM = "Szállítási módok"
export const SZALLITASI_KOLTSEG_FELIRAT = "Szállítási költség"

/*
  NEM A REGI OLDAL SZOVEGE (2026-12-28, kartya 09c25059): ez a ket mondat, es a ket nehez aru mod leirasa. A lap nem mondta ki,
  hogy elo allat csak szemelyesen veheto at, sem azt, hogy a nehez aru dijat az ingyenes hatar nem erinti; a regi "20 kg feletti"
  leiras pedig hamis volt, mert a pontosan 20 kg-os so is nehez aru.
*/
export const ELO_ALLAT_MONDAT =
  "Élő állatot csak személyesen, az üzletünkben adunk át."
export const ERTEKHATARTOL_FUGGETLEN = "értékhatártól függetlenül"
export const MEGRENDELES_VEGOSSZEG_FELIRAT = "Megrendelés végösszeg"

export const SZALLITASI_MODOK: readonly SzallitasiMod[] = [
  {
    mod: "PICKUP",
    szerep: null,
    nev: "Személyes átvétel az üzletünkben",
  },
  {
    mod: "GLS_HOME",
    szerep: "GLS_NORMAL",
    nev: "GLS házhozszállítás",
  },
  {
    mod: "GLS_POINT",
    szerep: "GLS_NORMAL",
    nev: "Átvétel a GLS csomagponton",
  },
  {
    mod: "GLS_HEAVY_HOME",
    szerep: "GLS_HEAVY",
    nev: "Nehéz áru házhozszállítása GLS futárszolgálattal",
    leiras: ["Nagy súlyú termékek, például 20 kg-os sók szállítási módja."],
  },
  {
    mod: "GLS_HEAVY_POINT",
    szerep: "GLS_HEAVY",
    nev: "Nehéz áru GLS csomagpontra szállítása",
    leiras: ["Nagy súlyú termékek, például 20 kg-os sók szállítási módja."],
  },
  {
    mod: "FOXPOST",
    szerep: "FOXPOST",
    nev: "Foxpost csomagautomaták",
    leiras: [
      "A FOXPOST egy egyszerű, rugalmas, érintkezésmentes és környezettudatos csomagátvételi és -küldési mód. Ha megrendelésed bármely FOXPOST csomagautomata egyikébe kéred, nem kell egész nap a futárra várnod. Az országos, folyamatosan bővülő csomagautomata-hálózat automatái könnyen hozzáférhetőek az ország számos pontján, hol beltérben, hol kültéren, és reggeltől estig elérhetőek. Miután átadtuk a FOXPOST-nak a csomagot, ők 1–2 munkanap alatt kiszállítják az automatába, majd sms-ben küldenek egy értesítőt és egy egyedi kódot, mellyel 3 napig átveheted. Fontos: az automatáknál csak bankkártyával tudsz fizetni. Csomagodat 14 napon belül a webshop kondíciói szerint visszaküldheted. Ezt bármelyik FOXPOST automatánál egyszerűen megteheted az egyedi csomagátvételi kód újbóli megadásával. Az automaták listáját és további információt ",
      { link: "itt", href: "https://www.foxpost.hu/csomagautomatak" },
      " találsz.",
    ],
  },
  // MPL (Balázs, 2026-12-31): a nevek; az árat a lap itt is a bolt beállításából veszi. A csomagautomata zárva van, nincs sora.
  {
    mod: "MPL_HOME",
    szerep: "MPL_HOME",
    nev: "MPL házhozszállítás",
  },
  {
    mod: "MPL_POSTAPONT",
    szerep: "MPL_POSTAPONT",
    nev: "Átvétel postán vagy MPL Postaponton",
  },
]
