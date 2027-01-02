import { describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"
import {
  GLS_KOVETKEZO_LEPES,
  KOVETKEZO_LEPES,
  boltiLepesek,
  cegAdatok,
  fizetesCimke,
  sikeroldal,
} from "./sikeroldal"

/**
 * A VISSZAIGAZOLO LAP (Figma 488:2 / 488:55 / 488:94). MI PIROSIT: ha a
 * FOXPOST-pont helyett a hazcim allna; ha vegyes kosarnal a bolti resz kerulne
 * elore, vagy a ket rendeles osszege nem a ketto egyutt; ha utanvetnel nem
 * latszana az atvetelkor fizetendo; ha a lap kovetesi szamot vagy levelet
 * igerne; ha a zarolt kartyat "fizetettnek" mondana.
 */
const foxpostRendeles = {
  id: "order_37",
  display_id: 37,
  email: "vevo@example.test",
  total: 14000,
  items: [{ id: "i1", product_title: "Hanna HI780-25", quantity: 1 }],
  shipping_address: {
    postal_code: "1111",
    city: "Budapest",
    address_1: "Teszt utca 1.",
  },
  shipping_methods: [
    {
      name: "Foxpost automata",
      total: 1150,
      data: {
        foxpost_pickup_point: {
          id: "hu04",
          name: "FOXPOST A-BOX Bp. 02. ker. Budagyöngye",
          address: "1026 Budapest, Szilágyi E. fasor 121.",
          variant: "FOXPOST A-BOX",
        },
      },
    },
  ],
  payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe" }] }],
}
const boltiRendeles = {
  id: "order_38",
  display_id: 38,
  email: "vevo@example.test",
  total: 8500,
  items: [{ id: "i2", product_title: "Mithrax sculptus", quantity: 1 }],
  shipping_methods: [{ name: "Személyes átvétel", total: 0, data: {} }],
  payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe" }] }],
}

describe("a visszaigazoló lap", () => {
  it("egy FOXPOST-rendelés: a pont típusa, neve, címe, a tételek és a díj", () => {
    const lap = sikeroldal(foxpostRendeles, null, false)
    expect(lap.rendelesszam).toBe("#37")
    expect(lap.fizetes).toBe("Bankkártya")
    expect(lap.vegosszeg).toBe(14000)
    expect(lap.teljesitesek).toEqual([
      {
        cimke: "1. Kiszállítandó rendelés",
        szallito: "foxpost",
        tipus: "Foxpost automata",
        hely: "FOXPOST A-BOX Bp. 02. ker. Budagyöngye",
        cim: "1026 Budapest, Szilágyi E. fasor 121.",
        tetelek: ["Hanna HI780-25 · 1 db"],
        szallitasiDij: 1150,
        atvetelkorFizetendo: null,
        kezelesiDij: null,
        fizetesMod: null,
      },
    ])
  })

  it("vegyes kosár: a kiszállított elöl, a bolti utána, bármelyik rendelés lapjáról", () => {
    for (const lap of [
      sikeroldal(foxpostRendeles, boltiRendeles, true),
      sikeroldal(boltiRendeles, foxpostRendeles, false),
    ]) {
      expect(lap.rendelesszam).toBe("#37, #38")
      expect(lap.teljesitesek.map((t) => [t.cimke, t.szallito])).toEqual([
        ["1. Kiszállítandó rendelés", "foxpost"],
        ["2. Személyes átvétel", "bolt"],
      ])
      expect(lap.teljesitesek[1].cim).toBe("1106 Budapest, Pesti Gábor utca 35")
      expect(lap.vegosszeg).toBe(22500)
      expect(lap.rendelesekSzama).toBe(2)
    }
  })

  it("utánvét: az átvételkor fizetendő összeg és a kezelési díj külön, a díj nem tétel", () => {
    const lap = sikeroldal(
      {
        ...foxpostRendeles,
        total: 15600,
        items: [
          ...foxpostRendeles.items,
          {
            id: "fee",
            title: "Utánvét kezelési díj",
            quantity: 1,
            total: 450,
            metadata: {
              acropora_line_item_kind: "fee",
              fee_type: "cash_on_delivery",
            },
          },
        ],
        payment_collections: [
          { payments: [{ provider_id: "pp_acropora_cod" }] },
        ],
      },
      null,
      false,
    )
    expect(lap.fizetes).toBe("Utánvét")
    expect(lap.teljesitesek[0].atvetelkorFizetendo).toBe(15600)
    expect(lap.teljesitesek[0].kezelesiDij).toBe(450)
    expect(lap.teljesitesek[0].tetelek).toEqual(["Hanna HI780-25 · 1 db"])
  })

  it("házhozszállításnál a cím, tisztán bolti rendelésnél a bolt", () => {
    const haz = sikeroldal(
      {
        ...foxpostRendeles,
        shipping_methods: [
          { name: "GLS házhozszállítás", total: 3500, data: {} },
        ],
      },
      null,
      false,
    )
    // a GLS házhozszállítás GLS-ként, a GLS logójával (a GLS-prompt 10. pontja)
    expect(haz.teljesitesek[0]).toMatchObject({
      szallito: "gls",
      hely: "GLS házhozszállítás",
      cim: "1111 Budapest, Teszt utca 1.",
      logo: "/images/gls.png",
    })
    const masik = sikeroldal(
      {
        ...foxpostRendeles,
        shipping_methods: [{ name: "Házhozszállítás", total: 3500, data: {} }],
      },
      null,
      false,
    )
    expect(masik.teljesitesek[0]).toMatchObject({ szallito: "haz" })
    expect(masik.teljesitesek[0].logo).toBeUndefined()
    expect(
      sikeroldal(boltiRendeles, null, false).teljesitesek[0].szallito,
    ).toBe("bolt")
  })

  it("nem ígér követési számot levélben", () => {
    // a vevőnek nem mondjuk ki a belső rendszer nevét (acrobot, 2026-11-02)
    expect(KOVETKEZO_LEPES).not.toMatch(/Acropora OS/)
    expect(GLS_KOVETKEZO_LEPES).not.toMatch(/Acropora OS/)
    expect(KOVETKEZO_LEPES).not.toMatch(/e-mail|levél|küldjük/i)
    expect(GLS_KOVETKEZO_LEPES).not.toMatch(/e-mail|levél|küldjük/i)
    expect(GLS_KOVETKEZO_LEPES).toContain("A GLS csomagszám akkor jelenik meg")
  })

  it("a GLS-pont a fajtájával, logójával és a nyitvatartással a cím mellett", () => {
    const pont = (type?: string) =>
      sikeroldal(
        {
          ...foxpostRendeles,
          shipping_methods: [
            {
              name: "GLS csomagpont",
              total: 1490,
              data: {
                gls_pickup_point: {
                  id: "L1",
                  name: "GLS Automata – Allee",
                  address: "1117 Budapest, Október huszonharmadika utca 8–10.",
                  ...(type ? { type } : {}),
                  hours: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
                    day,
                    from: "00:00",
                    to: "24:00",
                  })),
                },
              },
            },
          ],
        },
        null,
        false,
      ).teljesitesek[0]
    expect(pont("parcel-locker")).toMatchObject({
      szallito: "gls",
      tipus: "GLS Automata",
      cim: "1117 Budapest, Október huszonharmadika utca 8–10. · 0–24",
      logo: "/images/gls-automata.png",
    })
    expect(pont("parcel-shop")).toMatchObject({
      tipus: "GLS ParcelShop",
      logo: "/images/gls-csomagpont.png",
    })
    // egy fajta nélkül mentett régi pont: a régi felirat, a Csomagpont-logó
    expect(pont()).toMatchObject({
      tipus: "GLS csomagpont",
      logo: "/images/gls-csomagpont.png",
    })
  })

  // 0588e52b: az MPL-pont a fajtájával a szótárból, a hely és a cím a háttér listájából; a házhozszállítás a mód nevéből
  it("az MPL Postapont és automata a fajtájával, az MPL házhoz MPL-ként", () => {
    const mplPont = (kind: string) =>
      sikeroldal(
        {
          ...foxpostRendeles,
          shipping_methods: [
            {
              name: "MPL Postapont",
              total: 1890,
              data: {
                mpl_pickup_point: {
                  id: "501",
                  kind,
                  name: "Budapest 62 posta",
                  address: "1062 Budapest, Teréz krt. 51.",
                },
              },
            },
          ],
        },
        null,
        false,
      ).teljesitesek[0]
    expect(mplPont("postapont")).toMatchObject({
      szallito: "mpl",
      tipus: "MPL Postapont",
      hely: "Budapest 62 posta",
      cim: "1062 Budapest, Teréz krt. 51.",
    })
    expect(mplPont("locker")).toMatchObject({
      szallito: "mpl",
      tipus: "MPL csomagautomata",
    })
    const haz = sikeroldal(
      {
        ...foxpostRendeles,
        shipping_methods: [
          { name: "MPL házhozszállítás", total: 2490, data: {} },
        ],
      },
      null,
      false,
    ).teljesitesek[0]
    expect(haz).toMatchObject({ szallito: "mpl", tipus: "MPL házhozszállítás" })
  })
})

/**
 * A KÉT HELYEN ÁLLÓ MONDATOK: a konstans (a régi hívóknak) és a szótár (az oldal
 * ezt írja ki) betű szerint egyezik; a fizetés felirata és a teljesítés címkéje
 * a lap nyelvén áll.
 */
describe("a visszaigazoló oldal szövegei nyelvenként", () => {
  it("a magyar szótár betű szerint a konstans mondata", () => {
    const hu = translator("hu")
    expect(hu("orderConfirmed.nextStep")).toBe(KOVETKEZO_LEPES)
    expect(hu("orderConfirmed.nextStepGls")).toBe(GLS_KOVETKEZO_LEPES)
  })

  it("a fizetés felirata és a teljesítés címkéje angolul", () => {
    const en = translator("en")
    const stripe = {
      id: "o",
      payment_collections: [
        { payments: [{ provider_id: "pp_stripe_stripe" }] },
      ],
    }
    expect(fizetesCimke(stripe, en)).toBe("Card")
    expect(fizetesCimke(stripe)).toBe("Bankkártya")

    // the advance transfer is its own method: it used to fall through to "pay at pickup" (the test shop's order 60)
    const utalas = {
      id: "o",
      payment_collections: [
        { payments: [{ provider_id: "pp_acropora_transfer" }] },
      ],
    }
    expect(fizetesCimke(utalas)).toBe("Előre utalás")
    expect(fizetesCimke(utalas, en)).toBe("Bank transfer in advance")
    // the neighbours keep their words
    expect(
      fizetesCimke({
        id: "o",
        payment_collections: [
          { payments: [{ provider_id: "pp_system_default" }] },
        ],
      }),
    ).toBe("Fizetés átvételkor")
    const lap = sikeroldal(
      { id: "o", display_id: 5, shipping_methods: [{ name: "GLS házhoz" }] },
      null,
      false,
      en,
    )
    expect(lap.teljesitesek[0].cimke).toBe("1. Order to be delivered")
  })
})

/**
 * A SZÁLLÍTÁSI DÍJ AZ ÖSSZES SZÁLLÍTÁSI MÓDBÓL (murena saját előnézete,
 * fixtúra, acrobot 40313/40515; a két módú eset valódi rendelésen nem mért). MI PIROSÍT: ha egy rendelésnél, ahol a GLS
 * 4 500 Ft-os módja mellett van egy 0 Ft-os is, a lap „Ingyenes”-t (0) mutatna,
 * miközben a végösszeg a 4 500-at tartalmazza; ha az összeg több módnál nem az
 * összes mód összege; ha az egy módú rendelés díja változna.
 */
describe("a szállítási díj az összes szállítási módból áll", () => {
  const rendeles = (modok: { name: string; total: number }[]) => ({
    id: "order_90",
    display_id: 90,
    email: "vevo@example.test",
    total: 13500,
    items: [{ id: "i1", product_title: "Aqua Medic Reef Salt", quantity: 2 }],
    shipping_address: {
      postal_code: "1111",
      city: "Budapest",
      address_1: "Minta utca 12.",
    },
    shipping_methods: modok,
    payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe" }] }],
  })

  it("GLS 4 500 Ft és egy 0 Ft-os mód: a díj 4 500, nem a 0 Ft-os utolsó mód", () => {
    const lap = sikeroldal(
      rendeles([
        { name: "GLS házhozszállítás", total: 4500 },
        { name: "Kezelés", total: 0 },
      ]),
      null,
      false,
    )
    expect(lap.teljesitesek[0]!.szallitasiDij).toBe(4500)
  })

  it("a mód összege a `total`, ennek hiányában az `amount`; több mód összege összeadódik", () => {
    const lap = sikeroldal(
      {
        ...rendeles([]),
        shipping_methods: [
          { name: "GLS házhozszállítás", amount: 3000 },
          { name: "Felár", total: 1500 },
        ],
      },
      null,
      false,
    )
    expect(lap.teljesitesek[0]!.szallitasiDij).toBe(4500)
  })

  it("egy módnál a díj változatlan, szállítási mód nélkül 0", () => {
    expect(
      sikeroldal(
        rendeles([{ name: "GLS házhozszállítás", total: 3500 }]),
        null,
        false,
      ).teljesitesek[0]!.szallitasiDij,
    ).toBe(3500)
    expect(
      sikeroldal(rendeles([]), null, false).teljesitesek[0]!.szallitasiDij,
    ).toBe(0)
  })
})

describe("a szállítás típusa és helye a díjat hordozó módból jön", () => {
  const rendeles = (modok: object[]) => ({
    id: "order_91",
    display_id: 91,
    email: "vevo@example.test",
    total: 5650,
    items: [{ id: "i1", product_title: "Aqua Medic Reef Salt", quantity: 1 }],
    shipping_address: {
      postal_code: "1111",
      city: "Budapest",
      address_1: "Minta utca 12.",
    },
    shipping_methods: modok,
    payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe" }] }],
  })

  it("GLS házhozszállítás 4 500 Ft és egy mögé került 0 Ft-os mód: GLS marad a típus", () => {
    const t = sikeroldal(
      rendeles([
        { name: "GLS házhozszállítás", total: 4500 },
        { name: "Másik mód", total: 0 },
      ]),
      null,
      false,
    ).teljesitesek[0]!
    expect(t.szallito).toBe("gls")
    expect(t.hely).toBe("GLS házhozszállítás")
    expect(t.szallitasiDij).toBe(4500)
  })

  it("a 0 Ft-os, korábban választott Foxpost-pont nem írja felül a fizetős GLS módot", () => {
    const t = sikeroldal(
      rendeles([
        {
          name: "Foxpost csomagautomata",
          total: 0,
          data: {
            foxpost_pickup_point: { name: "Régi automata", variant: "apm" },
          },
        },
        { name: "GLS házhozszállítás", total: 4500 },
      ]),
      null,
      false,
    ).teljesitesek[0]!
    expect(t.szallito).toBe("gls")
    expect(t.hely).toBe("GLS házhozszállítás")
  })

  it("a díjas pontos mód mellett a mögé kerülő 0 Ft-os mód nem viszi el a pontot", () => {
    const t = sikeroldal(
      rendeles([
        {
          name: "Foxpost csomagautomata",
          total: 1150,
          data: {
            foxpost_pickup_point: { name: "Minta automata", variant: "apm" },
          },
        },
        { name: "Másik mód", total: 0 },
      ]),
      null,
      false,
    ).teljesitesek[0]!
    expect(t.szallito).toBe("foxpost")
    expect(t.hely).toBe("Minta automata")
  })
})

/**
 * A BOLTI ATVETEL "MI TORTENIK EZUTAN?" SORAI (acrobot 54187 es 54189). MI PIROSIT: a fizetesi sor a rossz szolgaltatohoz; kartyas, utanvetes vagy
 * ismeretlen szolgaltatonal fizetesi sor jelenne meg (csak amit biztosan tudunk); nem bolti teljesitesnek bolti sora lenne; az utalas sora nem a
 * fizetesi lepes sajat mondata; angol oldalon magyar sor; e-mailes igeret vagy nyitvatartas a sorok kozott.
 */
describe("a bolti átvétel következő lépése", () => {
  const boltiProvider = (provider: string | null) => ({
    ...boltiRendeles,
    payment_collections: provider
      ? [{ payments: [{ provider_id: provider }] }]
      : [],
  })
  const sorok = (
    provider: string | null,
    t = translator("hu"),
    locale: "hu" | "en" = "hu",
  ) =>
    boltiLepesek(
      sikeroldal(boltiProvider(provider), null, false, t).teljesitesek[0],
      t,
      locale,
    )
  const HELY =
    "Az átvétel helye: Acropora üzlet, 1106 Budapest, Pesti Gábor utca 35."
  // the footer's hours, closed days included: a buyer must not set out on a Monday (370f702d)
  const NYITVA =
    "Nyitvatartás: Kedd-Péntek 10-18, Szombat 10-14, Vasárnap-Hétfő Zárva."

  it("átvételkori fizetés: az üzlet, és hogy átvehető és fizetés átvételkor", () => {
    expect(sorok("pp_system_default")).toEqual([
      HELY,
      NYITVA,
      "Az üzletben átvehető. Fizetés átvételkor.",
    ])
  })

  it("előre utalás: az üzlet és a fizetési lépés saját mondata", () => {
    expect(sorok("pp_acropora_transfer")).toEqual([
      HELY,
      NYITVA,
      "Díjbekérő e-mailben, 8 napos fizetési határidővel.",
    ])
  })

  it("kártya, utánvét vagy ismeretlen szolgáltató: csak az üzlet, fizetési sor nélkül", () => {
    expect(sorok("pp_stripe_stripe")).toEqual([HELY, NYITVA])
    expect(sorok("pp_acropora_cod")).toEqual([HELY, NYITVA])
    expect(sorok(null)).toEqual([HELY, NYITVA])
  })

  it("nem bolti teljesítésnek nincs bolti sora", () => {
    const lap = sikeroldal(foxpostRendeles, null, false)
    expect(boltiLepesek(lap.teljesitesek[0])).toEqual([])
  })

  it("az angol oldalon angol a három sor, és a magyar mondat nem szivárog át", () => {
    const en = translator("en")
    expect(sorok("pp_system_default", en, "en")).toEqual([
      "Pick-up location: Acropora store, 1106 Budapest, Pesti Gábor utca 35.",
      "Opening hours: Tue-Fri 10-18, Sat 10-14, Sun-Mon Closed.",
      "Available for pick-up in the store. Payment at pick-up.",
    ])
  })

  it("a fizetési mód a vegyes kosár bolti felének rendeléséből jön", () => {
    const lap = sikeroldal(
      foxpostRendeles,
      boltiProvider("pp_system_default"),
      true,
    )
    expect(lap.teljesitesek.map((tj) => tj.fizetesMod)).toEqual([null, "bolti"])
  })
})

/*
  A CEGES VASARLAS ADATAI AZ OSSZESITOHOZ (A15). MI PIROSIT: a cegnev nelkuli (magan) rendelesen megjelenik egy "ceg"; a
  cegnev eltunik, ha nincs adoszam; az adoszam a cim metadata-janak MAS kulcsabol jon; egy ures szoveg adoszamnak szamit;
  a mezok szokozei bennmaradnak.
*/
describe("a ceges vasarlas adatai", () => {
  const cim = (
    company: string | null,
    metadata: Record<string, unknown> | null,
  ) => ({ billing_address: { company, metadata } }) as never

  it("cegnev es adoszam, szokoz nelkul", () => {
    expect(
      cegAdatok(cim("  Teszt Kft. ", { tax_id: " 12345676-2-13 " })),
    ).toEqual({
      nev: "Teszt Kft.",
      adoszam: "12345676-2-13",
    })
  })

  it("adoszam nelkul a cegnev egyedul all, adoszam kulcs nelkul is, ures szoveggel is", () => {
    expect(cegAdatok(cim("Teszt Kft.", null))).toEqual({
      nev: "Teszt Kft.",
      adoszam: null,
    })
    expect(cegAdatok(cim("Teszt Kft.", { tax_id: null }))).toEqual({
      nev: "Teszt Kft.",
      adoszam: null,
    })
    expect(cegAdatok(cim("Teszt Kft.", { tax_id: "  " }))).toEqual({
      nev: "Teszt Kft.",
      adoszam: null,
    })
    expect(cegAdatok(cim("Teszt Kft.", { adoszam: "12345676-2-13" }))).toEqual({
      nev: "Teszt Kft.",
      adoszam: null,
    })
  })

  it("cegnev nelkul (maganszemely, vagy nincs szamlazasi cim) nincs ceg, az adoszam sem szamit", () => {
    expect(cegAdatok(cim(null, { tax_id: "12345676-2-13" }))).toBeNull()
    expect(cegAdatok(cim("   ", null))).toBeNull()
    expect(cegAdatok({} as never)).toBeNull()
  })
})

/** MI PIROSÍT: a kártyával teljesen fizetett rendelés visszaigazoló lapja „Fizetés átvételkor"-t mond (teszt #329). */
describe("a kártyával fizetett rendelés visszaigazolása", () => {
  const credit_lines = [{ reference: "gift_card", amount: 11500 }]

  it("fizetési szolgáltató nélkül, nulla végösszeggel az ajándékkártyát nevezi meg", () => {
    expect(fizetesCimke({ id: "o", total: 0, credit_lines })).toBe(
      "Ajándékkártya",
    )
  })

  it("points that paid it all are named", () => {
    expect(
      fizetesCimke({
        id: "o",
        total: 0,
        credit_lines: [{ reference: "loyalty_points", amount: 11500 }],
      }),
    ).toBe("Hűségpont")
  })

  it("a részben kártyás rendelés a maradék módját nevezi meg", () => {
    expect(
      fizetesCimke({
        id: "o",
        total: 48500,
        credit_lines,
        payment_collections: [
          { payments: [{ provider_id: "pp_stripe_stripe" }] },
        ],
      }),
    ).toBe("Bankkártya")
  })
})

// card 125456f5: a gift-card order is not a parcel
describe("a csak ajándékkártyás rendelés visszaigazolása", () => {
  const kartyaRendeles = {
    ...foxpostRendeles,
    total: 10000,
    items: [
      {
        id: "i1",
        product_title: "Acropora ajándékkártya",
        quantity: 1,
        metadata: { acropora_line_item_kind: "gift_card" },
      },
    ],
    shipping_methods: [],
  }

  it("is a gift card sent by e-mail: no delivery label, address or fee", () => {
    const [blokk] = sikeroldal(
      kartyaRendeles as never,
      null,
      false,
    ).teljesitesek
    expect(blokk).toMatchObject({
      szallito: "ajandekkartya",
      cimke: "1. Ajándékkártya",
      hely: "E-mailben küldjük",
      cim: "",
      szallitasiDij: 0,
    })
    expect(blokk!.tetelek).toEqual(["Acropora ajándékkártya · 1 db"])
    expect(JSON.stringify(blokk)).not.toContain("Teszt utca")
  })

  it("a cart with goods beside a card keeps the delivery block", () => {
    const [blokk] = sikeroldal(
      {
        ...kartyaRendeles,
        items: [
          ...kartyaRendeles.items,
          { id: "i2", product_title: "Hanna HI780-25", quantity: 1 },
        ],
      } as never,
      null,
      false,
    ).teljesitesek
    expect(blokk!.szallito).not.toBe("ajandekkartya")
  })
})
