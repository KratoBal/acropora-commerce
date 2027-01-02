import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode
    href: string
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@modules/checkout/components/foxpost-logo", () => ({
  default: () => <span data-testid="foxpost-logo" />,
}))

vi.mock("@modules/order/components/bolti-resz-figyelo", () => ({
  default: ({ orderId, kesz }: { orderId: string; kesz: boolean }) => (
    <span data-testid="figyelo" data-rendeles={orderId} data-kesz={`${kesz}`} />
  ),
}))

import type { BoltiResz } from "@lib/util/bolti-resz"

import OrderCompletedTemplate from "./order-completed-template"

/*
  A SIKEROLDAL GLS-RENDELÉSNÉL (a GLS-prompt 10. pontja; Figma 508:451).
  MI PIROSIT: a GLS-pont blokkja nem a fajtája logójával áll; a „Mi történik
  ezután?” nem a GLS mondatát mondja; egy FOXPOST-rendelés GLS-logót vagy a
  GLS mondatát kapja.
*/
afterEach(cleanup)

const rendeles = (shipping: Record<string, unknown>) =>
  ({
    id: "order_50",
    display_id: 50,
    email: "vevo@example.test",
    total: 9800,
    currency_code: "huf",
    items: [{ id: "i1", product_title: "Salifert KH/Alk teszt", quantity: 1 }],
    shipping_address: {
      postal_code: "1111",
      city: "Budapest",
      address_1: "Teszt utca 1.",
    },
    shipping_methods: [shipping],
    payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe" }] }],
  }) as never

const lap = async (shipping: Record<string, unknown>) =>
  render(
    await OrderCompletedTemplate({
      order: rendeles(shipping),
      countryCode: "hu",
    }),
  )

describe("a sikeroldal GLS-rendelésnél", () => {
  it("a GLS Automata logója, a nyitvatartás és a GLS következő lépése", async () => {
    await lap({
      name: "GLS csomagpont",
      total: 1490,
      data: {
        gls_pickup_point: {
          id: "L1",
          name: "GLS Automata – Allee",
          address: "1117 Budapest, Október huszonharmadika utca 8–10.",
          type: "parcel-locker",
          hours: [1, 2, 3, 4, 5, 6, 7].map((day) => ({
            day,
            from: "00:00",
            to: "24:00",
          })),
        },
      },
    })
    expect(screen.getByTestId("teljesites-logo").getAttribute("src")).toBe(
      "/images/gls-automata.png",
    )
    expect(screen.getByTestId("teljesites-blokk").textContent).toContain(
      "1117 Budapest, Október huszonharmadika utca 8–10. · 0–24",
    )
    expect(screen.getByTestId("mi-tortenik").textContent).toContain(
      "A GLS csomagszám akkor jelenik meg, amikor a csomagot feladtuk.",
    )
  })

  it("a FOXPOST-rendelés nem kap GLS-logót és GLS-mondatot", async () => {
    await lap({
      name: "Foxpost automata",
      total: 1150,
      data: {
        foxpost_pickup_point: {
          id: "hu04",
          name: "FOXPOST A-BOX",
          address: "1026 Budapest, X",
        },
      },
    })
    expect(screen.queryByTestId("teljesites-logo")).toBeNull()
    expect(screen.getByTestId("mi-tortenik").textContent).not.toContain("GLS")
  })
})

/*
  A BOLTI ATVETEL "MI TORTENIK EZUTAN?" DOBOZA (acrobot 54187 es 54189).
  MI PIROSIT: egy tiszta bolti rendelesen nincs doboz; az atvetelkori fizetes sora kartyas rendelesen is megjelenik; az utalasnal nem a fizetesi lepes
  mondata all; egy futaros rendelesen megjelenik a bolti sor; a vegyes kosarban eltunik a csomag mondata a bolti sor mellol.
*/
describe("a bolti átvétel doboza a visszaigazoló oldalon", () => {
  const bolti = (provider: string) =>
    ({
      id: "order_60",
      display_id: 60,
      email: "vevo@example.test",
      total: 3000,
      currency_code: "huf",
      items: [
        { id: "i1", product_title: "Phytoplankton 1000 ml", quantity: 1 },
      ],
      shipping_methods: [{ name: "Bolti átvétel", total: 0, data: {} }],
      payment_collections: [{ payments: [{ provider_id: provider }] }],
    }) as never
  const doboz = async (provider: string) => {
    render(
      await OrderCompletedTemplate({
        order: bolti(provider),
        countryCode: "hu",
      }),
    )
    return screen.queryByTestId("mi-tortenik")
  }

  it("átvételkori fizetés: az üzlet és a két mondat", async () => {
    const d = await doboz("pp_system_default")
    expect(d?.textContent).toContain("Mi történik ezután?")
    expect(d?.textContent).toContain(
      "Az átvétel helye: Acropora üzlet, 1106 Budapest, Pesti Gábor utca 35.",
    )
    expect(d?.textContent).toContain(
      "Az üzletben átvehető. Fizetés átvételkor.",
    )
    expect(d?.textContent).toContain(
      "Nyitvatartás: Kedd-Péntek 10-18, Szombat 10-14, Vasárnap-Hétfő Zárva.",
    )
    expect(d?.textContent).not.toContain("követési")
  })

  it("előre utalás: a fizetési lépés saját mondata", async () => {
    const d = await doboz("pp_acropora_transfer")
    expect(d?.textContent).toContain(
      "Díjbekérő e-mailben, 8 napos fizetési határidővel.",
    )
    expect(d?.textContent).not.toContain("Fizetés átvételkor")
  })

  it("bankkártya: az üzlet, de fizetési sor nincs", async () => {
    const d = await doboz("pp_stripe_stripe")
    // the place and the hours, no payment line
    expect(screen.getAllByTestId("bolti-lepes")).toHaveLength(2)
    expect(d?.textContent).not.toContain("Fizetés átvételkor")
    expect(d?.textContent).not.toContain("Díjbekérő")
  })

  it("egy futáros rendelésen nincs bolti sor", async () => {
    await lap({ name: "GLS házhozszállítás", total: 3500, data: {} })
    expect(screen.queryByTestId("bolti-lepes")).toBeNull()
  })

  it("vegyes kosár: a csomag mondata és a bolti sor együtt áll", async () => {
    render(
      await OrderCompletedTemplate({
        order: rendeles({ name: "GLS házhozszállítás", total: 3500, data: {} }),
        par: bolti("pp_stripe_stripe"),
        parBolti: true,
        countryCode: "hu",
      }),
    )
    const d = screen.getByTestId("mi-tortenik")
    expect(d.textContent).toContain("Összekészítjük a csomagot.")
    expect(d.textContent).toContain("Az átvétel helye:")
  })
})

/*
  A VENDEG BEJARATA A VISSZAIGAZOLO OLDALON (a "Rendelesem" oldal hianylistaja, 2026-11-05).
  MI PIROSIT: a bejelentkezetlen latogato nem kap hivatkozast a vendeg lapra; a bejelentkezett kap egyet (neki a
  fiok rendelesei a bejarat); a hivatkozas masra visz; a felirat nem a szotarbol jon (angol oldalon is magyar).
*/
describe("a vendég bejárata a rendelés-visszaigazoló oldalon", () => {
  const fogyasztoi = {
    name: "GLS csomagpont",
    total: 1490,
    data: {},
  }
  const oldal = async (extra: {
    vendeg?: boolean
    masFiok?: boolean
    countryCode?: string
  }) =>
    render(
      await OrderCompletedTemplate({
        order: rendeles(fogyasztoi),
        countryCode: extra.countryCode ?? "hu",
        vendeg: extra.vendeg,
        masFiok: extra.masFiok,
      }),
    )

  it("vendégnek van hivatkozás a Rendelés megtekintése lapra, bejelentkezettnek nincs", async () => {
    await oldal({ vendeg: true })
    const link = screen.getByTestId("rendeles-megtekintese-link")
    expect(link.getAttribute("href")).toBe("/rendeles-megtekintese")
    expect(link.textContent).toBe("Rendelés megtekintése")
    // a guest has no account: "Rendeléseim" would be a sign-in form, so it is not there at all
    expect(screen.queryByTestId("rendeleseim")).toBeNull()
    cleanup()
    await oldal({ vendeg: false })
    expect(screen.queryByTestId("rendeles-megtekintese-link")).toBeNull()
    expect(screen.getByTestId("rendeleseim").getAttribute("href")).toContain(
      "/account/orders",
    )
    cleanup()
    await oldal({})
    expect(screen.queryByTestId("rendeles-megtekintese-link")).toBeNull()
  })

  it("más fiókkal belépve nincs gomb a rendelésekhez: az a lista nem tartalmazza", async () => {
    await oldal({ vendeg: false, masFiok: true })
    expect(screen.queryByTestId("rendeleseim")).toBeNull()
    expect(screen.queryByTestId("rendeles-megtekintese-link")).toBeNull()
  })

  it("az angol oldalon a felirat angol", async () => {
    await oldal({ vendeg: true, countryCode: "en-hu" })
    expect(screen.getByTestId("rendeles-megtekintese-link").textContent).toBe(
      "View your order",
    )
  })
})

/*
  AZ ELORE UTALAS ES A CEGES VASARLAS A VISSZAIGAZOLO LAPON (A15). MI PIROSIT: az utalasos, kiszallitott rendeles
  "Osszekeszitjuk a csomagot" mondatot kap (a csomag a befizetes utan keszul); a dijbekero es a 8 nap nem all ott; a kartyas
  rendelesre is az utalas mondata kerul; a bolti atvetel utalasa ketszer mondana az utalast; a ceges vasarlas cege vagy
  adoszama nem latszik az osszesitoben, vagy a magan vasarlas kap ilyen sort.
*/
describe("előre utalás és céges vásárlás a visszaigazoló lapon", () => {
  const rend = (provider: string, billing?: Record<string, unknown>) =>
    ({
      id: "order_60",
      display_id: 60,
      email: "vevo@example.test",
      total: 4700,
      currency_code: "huf",
      items: [{ id: "i1", product_title: "Teszt termék", quantity: 1 }],
      shipping_address: {
        postal_code: "1051",
        city: "Budapest",
        address_1: "Teszt utca 1.",
      },
      ...(billing ? { billing_address: billing } : {}),
      shipping_methods: [
        { name: "GLS házhozszállítás", total: 3500, data: {} },
      ],
      payment_collections: [{ payments: [{ provider_id: provider }] }],
    }) as never
  const oldal = async (order: never) =>
    render(await OrderCompletedTemplate({ order, countryCode: "hu" }))

  it("a kiszállított előre utalásos rendelés a díjbekérőt és a befizetés utáni összekészítést mondja", async () => {
    await oldal(rend("pp_acropora_transfer"))
    const d = screen.getByTestId("mi-tortenik").textContent ?? ""
    expect(d).toContain(
      "A díjbekérőt e-mailben küldjük, 8 napos fizetési határidővel.",
    )
    expect(d).toContain("A csomagot a befizetés beérkezése után állítjuk össze")
    expect(d).not.toContain("Összekészítjük a csomagot.")
    expect(d).not.toContain("GLS követési szám")
  })

  it("vegyes kosár: a kártyás kiszállítás mondata marad, az utalásos bolti rész nem veszi át", async () => {
    const bolti = {
      ...(rend("pp_acropora_transfer") as object),
      id: "order_61",
      display_id: 61,
      shipping_methods: [{ name: "Bolti átvétel", total: 0, data: {} }],
    } as never
    render(
      await OrderCompletedTemplate({
        order: rend("pp_stripe_stripe"),
        par: bolti,
        parBolti: true,
        countryCode: "hu",
      }),
    )
    const d = screen.getByTestId("mi-tortenik").textContent ?? ""
    expect(d).toContain("Összekészítjük a csomagot.")
    expect(d).not.toContain("befizetés beérkezése után állítjuk össze")
  })

  it("kártyás és utánvétes rendelésen marad a régi mondat", async () => {
    await oldal(rend("pp_stripe_stripe"))
    expect(screen.getByTestId("mi-tortenik").textContent).toContain(
      "Összekészítjük a csomagot.",
    )
    expect(screen.getByTestId("mi-tortenik").textContent).not.toContain(
      "díjbekérő",
    )
    cleanup()
    await oldal(rend("pp_acropora_cod"))
    expect(screen.getByTestId("mi-tortenik").textContent).not.toContain(
      "díjbekérő",
    )
  })

  it("az összesítőben a cég neve és az adószám látszik, magánvásárláson nem", async () => {
    await oldal(
      rend("pp_acropora_transfer", {
        company: "Teszt Kft.",
        metadata: { tax_id: "12345676-2-13" },
      }),
    )
    const o = screen.getByTestId("rendeles-osszesito").textContent ?? ""
    expect(o).toContain("CégTeszt Kft.")
    expect(o).toContain("Adószám12345676-2-13")
    cleanup()
    await oldal(
      rend("pp_acropora_transfer", {
        company: "",
        metadata: { tax_id: "12345676-2-13" },
      }),
    )
    const m = screen.getByTestId("rendeles-osszesito").textContent ?? ""
    expect(m).not.toContain("Adószám")
    expect(m).not.toContain("Cég")
  })

  it("cég adószám nélkül: a cégnév egyedül áll", async () => {
    await oldal(
      rend("pp_stripe_stripe", { company: "Teszt Kft.", metadata: null }),
    )
    const o = screen.getByTestId("rendeles-osszesito").textContent ?? ""
    expect(o).toContain("CégTeszt Kft.")
    expect(o).not.toContain("Adószám")
  })

  it("angol oldalon a három új szöveg angol", async () => {
    render(
      await OrderCompletedTemplate({
        order: rend("pp_acropora_transfer", {
          company: "Teszt Kft.",
          metadata: { tax_id: "12345676-2-13" },
        }),
        countryCode: "en-hu",
      }),
    )
    expect(screen.getByTestId("mi-tortenik").textContent).toContain(
      "We send the proforma invoice by e-mail",
    )
    const o = screen.getByTestId("rendeles-osszesito").textContent ?? ""
    expect(o).toContain("CompanyTeszt Kft.")
    expect(o).toContain("Tax number12345676-2-13")
  })
})

/*
  A HIANYZO BOLTI RESZ (a4be01b3). MI PIROSIT: a lap teljesnek latszik, mikozben
  a bolti rendeles hianyzik; a ket allapot szovege felcserelodik; a vegosszeg
  melle nem kerul oda, hogy a bolti resz nincs benne; a figyelo nem fut.
*/
const vegyesLap = async (boltiResz: BoltiResz | null) =>
  render(
    await OrderCompletedTemplate({
      order: rendeles({ name: "Házhozszállítás" }),
      countryCode: "hu",
      boltiResz,
    }),
  )

const tetelek = [{ title: "Bohóchal", quantity: 2 }]

describe("a sikeroldal hiányzó bolti résznél", () => {
  it("készül: ezt írja, a tételekkel, és figyel", async () => {
    await vegyesLap({ state: "preparing", items: tetelek })
    const blokk = screen.getByTestId("bolti-resz")
    expect(blokk.textContent).toContain(
      "A bolti átvételes rendelésed még készül",
    )
    expect(blokk.textContent).toContain("ne rendeld meg újra")
    expect(blokk.textContent).toContain("Bohóchal · 2 db")
    expect(screen.getByTestId("bolti-resz-nincs-benne")).toBeTruthy()
    expect(screen.getByTestId("figyelo").getAttribute("data-kesz")).toBe(
      "false",
    )
    expect(screen.getByTestId("figyelo").getAttribute("data-rendeles")).toBe(
      "order_50",
    )
  })

  it("késik: feldolgozás alatt, felvesszük a kapcsolatot, és tovább figyel", async () => {
    await vegyesLap({ state: "contact", items: tetelek })
    const blokk = screen.getByTestId("bolti-resz")
    expect(blokk.textContent).toContain("feldolgozás alatt")
    expect(blokk.textContent).toContain("Felvesszük veled a kapcsolatot")
    expect(blokk.textContent).toContain("ne rendeld meg újra")
    expect(screen.getByTestId("figyelo").getAttribute("data-kesz")).toBe(
      "false",
    )
  })

  it("közös kártyás fizetésnél megmondja, hogy a bankban a két rész van zárolva", async () => {
    await vegyesLap({ state: "contact", items: tetelek, card_held: true })
    expect(screen.getByTestId("bolti-resz-nincs-benne").textContent).toContain(
      "a két rész összege együtt van zárolva",
    )
    cleanup()
    await vegyesLap({ state: "contact", items: tetelek, card_held: false })
    expect(
      screen.getByTestId("bolti-resz-nincs-benne").textContent,
    ).not.toContain("zárolva")
  })

  it("létrejött, de a lap még nem látja: ezt mondja, és a figyelő bővít", async () => {
    await vegyesLap({ state: "done", order_id: "order_51" })
    expect(screen.getByTestId("bolti-resz").textContent).toContain(
      "is létrejött",
    )
    expect(screen.queryByTestId("bolti-resz-nincs-benne")).toBeNull()
    expect(screen.getByTestId("figyelo").getAttribute("data-kesz")).toBe("true")
  })

  // barracuda, #1273: preparing, hiba, preparing sorrendben a blokk visszajon, es a figyelo vegig fut
  it("ha a lekérdezés hibázik, nem látszik teljesnek, figyel, és utána visszajön a blokk", async () => {
    const sablon = async (boltiResz: BoltiResz) =>
      await OrderCompletedTemplate({
        order: rendeles({ name: "Házhozszállítás" }),
        countryCode: "hu",
        boltiResz,
      })
    const preparing: BoltiResz = { state: "preparing", items: tetelek }
    const { rerender } = render(await sablon(preparing))
    rerender(await sablon({ state: "unknown" }))
    const blokk = screen.getByTestId("bolti-resz")
    expect(blokk.textContent).toContain("még ellenőrizzük")
    expect(blokk.textContent).toContain("ne rendeld meg újra")
    // a hiba nem allitja, hogy van bolti resz
    expect(blokk.textContent).not.toContain("Bolti átvételes rész")
    expect(screen.queryByTestId("bolti-resz-nincs-benne")).toBeNull()
    expect(screen.getByTestId("figyelo").getAttribute("data-kesz")).toBe(
      "false",
    )
    rerender(await sablon(preparing))
    expect(screen.getByTestId("bolti-resz").textContent).toContain("még készül")
  })

  it.each([null, { state: "none" } as const])(
    "bolti rész nélkül (%j) se blokk, se figyelő",
    async (resz) => {
      await vegyesLap(resz)
      expect(screen.queryByTestId("bolti-resz")).toBeNull()
      expect(screen.queryByTestId("figyelo")).toBeNull()
      expect(screen.queryByTestId("bolti-resz-nincs-benne")).toBeNull()
    },
  )
})

// card 125456f5: nothing on the page speaks of a parcel, a shipping fee or a tracking number for a gift card
describe("a sikeroldal ajándékkártyánál", () => {
  it("says it is sent by e-mail, and nothing of a parcel", async () => {
    const order = {
      ...(rendeles({}) as object),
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
    render(
      await OrderCompletedTemplate({
        order: order as never,
        countryCode: "hu",
      }),
    )
    const lapSzovege = screen.getByTestId("teljesites").textContent ?? ""
    expect(lapSzovege).toContain(
      "Az ajándékkártyát e-mailben küldjük el: azonnal",
    )
    for (const szo of ["csomag", "Szállítás", "követési", "Kiszállítandó"]) {
      expect(lapSzovege).not.toContain(szo)
    }
  })
})

// the buyer walk of 2026-12-28: a mixed cart collected in the store named the place twice, one line under the other
describe("a vegyes kosár, ha mindkét rész az üzletben vehető át", () => {
  it("says the place once", async () => {
    const bolti = rendeles({ name: "Személyes átvétel", total: 0 })
    render(
      await OrderCompletedTemplate({
        order: bolti,
        par: { ...(bolti as object), id: "order_51", display_id: 51 } as never,
        parBolti: true,
        countryCode: "hu",
      }),
    )
    const sorok = screen
      .getAllByTestId("bolti-lepes")
      .map((e) => e.textContent ?? "")
    expect(sorok.filter((s) => s.startsWith("Az átvétel helye:"))).toHaveLength(
      1,
    )
  })
})

/*
  THE DEDUCTION'S ROW (Picasso, 2026-12-31): paid in part with points or a gift card, the customer sees what it took off, above the total.
  RED IF: the row is missing or stands after the total; it names the wrong means; an order without one gets a row.
*/
describe("a levonás sora az összesítőben", () => {
  const sorok = async (credit_lines: unknown[]) => {
    render(
      await OrderCompletedTemplate({
        order: {
          ...(rendeles({ name: "GLS", amount: 0, data: {} }) as object),
          credit_lines,
        } as never,
        countryCode: "hu",
      } as never),
    )
    return Array.from(
      screen.getByTestId("rendeles-osszesito").querySelectorAll("dl > *"),
      (e) => e.textContent!.replace(/\u00a0/g, " "),
    )
  }

  it.each([
    ["loyalty_points", "Hűségpont-5 000 Ft"],
    ["gift_card", "Ajándékkártya-5 000 Ft"],
  ])("%s: a végösszeg fölött áll", async (reference, sor) => {
    const l = await sorok([{ id: "cl", amount: 5000, reference }])
    expect(l).toContain(sor)
    expect(l.indexOf(sor)).toBe(
      l.findIndex((s) => s.startsWith("Végösszeg")) - 1,
    )
  })

  it("visszaírt pontnál a ténylegesen fizetett rész áll ott, teljes visszaírásnál semmi", async () => {
    const vissza = (amount: number) => [
      { id: "a", amount: 5000, reference: "loyalty_points" },
      { id: "b", amount, reference: "loyalty_points" },
    ]
    expect(await sorok(vissza(-2000))).toContain("Hűségpont-3 000 Ft")
    cleanup()
    expect((await sorok(vissza(-5000))).join()).not.toContain("Hűségpont")
  })

  it("levonás nélkül nincs sor", async () => {
    expect((await sorok([])).join()).not.toMatch(/Hűségpont|Ajándékkártya/)
  })
})
