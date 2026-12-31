import { describe, expect, it } from "vitest"

import {
  rendelesiAdatok,
  szallitasiCsoportok,
  tetelSor,
} from "./fizetesi-oldal"

/**
 * A FIZETESI OLDAL ADATAI (Figma 209:3). MI PIROSIT: ha a nev a Figmaval
 * ellentetes sorrendben all; ha a ceges szamlazasnal nem a cegnev latszik; ha
 * a vegyes kosar elo allatos resze nem kulon, szemelyes atveteles csoport; ha
 * a csomagpontos mod a hazcimet mutatja a pont helyett; ha kitalalt csoport
 * jelenik meg (a Figma "Normál / Nagyméretű" csoportjai nalunk nem leteznek).
 */
const cim = {
  first_name: "Balázs",
  last_name: "Kratochwill",
  phone: "+36 20 123 4567",
  postal_code: "1111",
  city: "Budapest",
  address_1: "Minta utca 12.",
}

describe("a rendelési adatok", () => {
  it("a Figma sorrendjében, a cégnévvel ha van", () => {
    expect(
      rendelesiAdatok({
        email: "balazs@example.hu",
        shipping_address: cim,
        billing_address: { ...cim, company: "Acropora Kft." },
      }),
    ).toEqual({
      kapcsolat: {
        // magyarul a vezetéknév áll elöl (acrobot, 2026-11-02), mint a cím lépésben
        nev: "Kratochwill Balázs",
        elerhetoseg: "balazs@example.hu · +36 20 123 4567",
      },
      szamlazas: { nev: "Acropora Kft.", cim: "1111 Budapest, Minta utca 12." },
    })
  })

  it("külön számlázási cím nélkül a szállítási a számlázási", () => {
    expect(
      rendelesiAdatok({ email: "x@y.z", shipping_address: cim }).szamlazas.nev,
    ).toBe("Kratochwill Balázs")
  })

  it("angolul az utónév áll elöl", () => {
    expect(
      rendelesiAdatok({ email: "x@y.z", shipping_address: cim }, "en").kapcsolat
        .nev,
    ).toBe("Balázs Kratochwill")
  })
})

describe("a szállítási csoportok", () => {
  const items = [
    { id: "i1", product_title: "Reef LED 160 Pro", quantity: 1, total: 289900 },
    {
      id: "i2",
      product_title: "Aquaforest Reef Salt",
      quantity: 2,
      total: 69800,
    },
    {
      id: "i3",
      product_title: "Acropora tenuis „Miami Vice”",
      quantity: 1,
      total: 24900,
    },
  ]

  it("a csomagpontos mód a pontot mutatja, nem a házcímet", () => {
    const [cs] = szallitasiCsoportok(
      {
        items: items.slice(0, 2),
        shipping_address: cim,
        shipping_methods: [
          {
            name: "Foxpost csomagpont",
            total: 1490,
            data: {
              foxpost_pickup_point: {
                id: "hu04",
                name: "FOXPOST A-BOX Budagyöngye",
                address: "1026 Budapest, Szilágyi E. fasor 121.",
              },
            },
          },
        ],
      },
      new Set(),
    )
    expect(cs).toEqual({
      cimke: "1. Kiszállítás",
      mod: "Foxpost csomagpont",
      osszeg: 1490,
      tetelek: ["Reef LED 160 Pro", "Aquaforest Reef Salt ×\u00a02"],
      hova: "FOXPOST A-BOX Budagyöngye · 1026 Budapest, Szilágyi E. fasor 121.",
    })
  })

  // az utánvét kezelési díja nem kiszállítandó tétel (0a1b0ee6; a teszt kirakaton „… + Utánvét kezelési díj” állt a csoportban)
  it("az utánvét díj-sora nem kerül a csoport tételei közé", () => {
    const [cs] = szallitasiCsoportok(
      {
        items: [
          items[0],
          {
            id: "dij",
            title: "Utánvét kezelési díj",
            quantity: 1,
            total: 450,
            metadata: { acropora_line_item_kind: "fee" },
          },
        ],
        shipping_address: cim,
        shipping_methods: [{ name: "Foxpost csomagpont", total: 1150 }],
      },
      new Set(),
    )
    expect(cs.tetelek).toEqual(["Reef LED 160 Pro"])
  })

  it("az MPL-pontos mód is a pontot mutatja (0588e52b)", () => {
    const [cs] = szallitasiCsoportok(
      {
        items: items.slice(0, 1),
        shipping_address: cim,
        shipping_methods: [
          {
            name: "MPL csomagautomata",
            total: 1390,
            data: {
              mpl_pickup_point: {
                id: "902",
                name: "MPL automata Allee",
                address: "1117 Budapest, Október 23. u. 8.",
              },
            },
          },
        ],
      },
      new Set(),
    )
    expect(cs.hova).toBe(
      "MPL automata Allee · 1117 Budapest, Október 23. u. 8.",
    )
  })

  it("vegyes kosárnál az élő állat külön, személyes átvétellel, a bolt címével", () => {
    const csoportok = szallitasiCsoportok(
      {
        items,
        shipping_address: cim,
        shipping_methods: [
          { name: "GLS házhozszállítás", amount: 2490, data: {} },
        ],
      },
      new Set(["i3"]),
    )
    expect(
      csoportok.map((c) => [
        c.cimke,
        c.mod,
        c.osszeg,
        c.tetelek.join(" + "),
        c.hova,
      ]),
    ).toEqual([
      [
        "1. Kiszállítás",
        "GLS házhozszállítás",
        2490,
        "Reef LED 160 Pro + Aquaforest Reef Salt ×\u00a02",
        "1111 Budapest, Minta utca 12.",
      ],
      [
        "2. Élőállat",
        "Személyes átvétel",
        0,
        "Acropora tenuis „Miami Vice”",
        "1106 Budapest, Pesti Gábor utca 35",
      ],
    ])
  })

  /*
    SZEMELYES ATVETELNEL A CSOPORT "ATVETEL" (acrobot 49701, a teszt kirakat kepen merve: a boltban atvett kosar "1. KISZALLITAS"
    csoportot mutatott). MI PIROSIT: ha a szemelyes atvetel csoportja "Kiszallitas" marad; ha a hova a vevo hazcime
    (a bolt cime kell); ha a sima kiszallitas is "Atvetel" lenne.
  */
  it("személyes átvételnél a csoport Átvétel, és a hova a bolt címe, nem a vevő háza", () => {
    const kosar = {
      items: items.slice(0, 2),
      shipping_address: cim,
      shipping_methods: [{ name: "Átvétel a boltban", total: 0, data: {} }],
    }
    const [atvetel] = szallitasiCsoportok(kosar, new Set(), undefined, true)
    expect(atvetel).toEqual({
      cimke: "1. Átvétel",
      // a bolt neve, nem a Medusa opció neve (acrobot 56833)
      mod: "Acropora üzlet",
      osszeg: 0,
      tetelek: ["Reef LED 160 Pro", "Aquaforest Reef Salt ×\u00a02"],
      hova: "1106 Budapest, Pesti Gábor utca 35",
    })
    // az alapértelmezés (nem átvétel) a kiszállítás, a vevő címével, és ott a mód neve marad
    const [kiszallitas] = szallitasiCsoportok(kosar, new Set())
    expect(kiszallitas?.cimke).toBe("1. Kiszállítás")
    expect(kiszallitas?.mod).toBe("Átvétel a boltban")
    expect(kiszallitas?.hova).toBe("1111 Budapest, Minta utca 12.")
  })

  it("szállítási mód nélkül nincs kitalált csoport", () => {
    expect(
      szallitasiCsoportok(
        { items: items.slice(0, 1), shipping_methods: [] },
        new Set(),
      ),
    ).toEqual([])
  })

  it("a tétel sora a darabszámot csak egynél többnél írja", () => {
    expect(tetelSor({ id: "a", title: "Só", quantity: 1 })).toBe("Só")
    expect(tetelSor({ id: "a", title: "Só", quantity: 3 })).toBe("Só ×\u00a03")
  })
})
