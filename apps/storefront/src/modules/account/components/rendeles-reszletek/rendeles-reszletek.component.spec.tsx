import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/own-withdrawal", () => ({ submitOwnWithdrawal: vi.fn() }))
vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))

import RendelesReszletek from "."

afterEach(() => cleanup())

const RENDELES = {
  id: "order_1",
  display_id: 1,
  currency_code: "huf",
  created_at: "2026-09-29T13:06:53.470Z",
  total: 4950,
  payment_status: "awaiting",
  items: [
    {
      id: "i1",
      title: "Aquavital Perlonvatta 100g",
      product_title: "Aquavital Perlonvatta 100g",
      quantity: 1,
      total: 1000,
      metadata: {},
    },
    {
      id: "i2",
      title: "Utánvét kezelési díj",
      product_title: null,
      quantity: 1,
      total: 450,
      metadata: { acropora_line_item_kind: "fee" },
    },
  ],
  shipping_methods: [{ name: "GLS házhozszállítás", total: 3500 }],
  shipping_address: {
    first_name: "P5",
    last_name: "Teszt",
    address_1: "Minta utca 12.",
    postal_code: "1111",
    city: "Budapest",
  },
  billing_address: {
    first_name: "P5",
    last_name: "Teszt",
    address_1: "Minta utca 12.",
    postal_code: "1111",
    city: "Budapest",
    company: null,
    metadata: {},
  },
  payment_collections: [
    { payments: [], payment_sessions: [{ provider_id: "pp_acropora_cod" }] },
  ],
} as never

const ALLAPOT = {
  order_id: "order_1",
  status: "pending_processing",
  label: "Feldolgozásra vár",
  updated_at: "x",
}

/**
 * A RENDELES RESZLETEI (249:96). MI PIROSIT: ha a fej nem a rendelesszamot,
 * az allapotot es a fizetesi modot mutatja; ha a dijsor a Tételek koze kerul;
 * ha a vegosszeg "Fizetett"-nek mondja a fizetesre varo rendelest; ha a
 * kerdes-link nem a bolt cimere, a rendelesszammal megy; ha allapot nelkul
 * a lap elesik.
 */
describe("a rendelés részletei", () => {
  it("a fej: szám, állapot, dátum, fizetési mód, végösszeg, fizetési állapot", () => {
    render(<RendelesReszletek rendeles={RENDELES} allapot={ALLAPOT} />)
    expect(screen.getByTestId("rendeles-szam").textContent).toBe("#1")
    expect(screen.getAllByTestId("rendeles-allapot")[0].textContent).toBe(
      "Beérkezett",
    )
    const sor = screen.getByTestId("rendeles-fej-sor").textContent ?? ""
    expect(sor).toContain("2026. szeptember 29.")
    expect(sor).toContain("Utánvét")
    expect(sor).toMatch(/4\s?950/)
    expect(sor).toContain("fizetésre vár")
  })

  it("a fizetési állapot a fizetés fajtája szerint: utánvét átvételkor, a feloldott zárolás nem 'fizetés törölve' (acrobot 60913)", () => {
    const { unmount } = render(
      <RendelesReszletek
        rendeles={RENDELES}
        allapot={{ ...ALLAPOT, payment_kind: "cod" }}
      />,
    )
    let sor = screen.getByTestId("rendeles-fej-sor").textContent ?? ""
    expect(sor).toContain("utánvét")
    expect(sor).not.toContain("fizetésre vár")
    unmount()
    render(
      <RendelesReszletek
        rendeles={
          { ...(RENDELES as object), payment_status: "canceled" } as never
        }
        allapot={{ ...ALLAPOT, payment_kind: "card_released" }}
      />,
    )
    sor = screen.getByTestId("rendeles-fej-sor").textContent ?? ""
    expect(sor).toContain("fizetés az áru megérkezése után")
    expect(sor).not.toContain("fizetés törölve")
  })

  it("a Tételek a terméket mutatja, a díjat nem; a Teljesítés a szállítási módot és címet", () => {
    render(<RendelesReszletek rendeles={RENDELES} allapot={ALLAPOT} />)
    const tetelek = screen.getByTestId("rendeles-tetelek")
    expect(within(tetelek).getAllByRole("listitem")).toHaveLength(1)
    expect(tetelek.textContent).toContain("Aquavital Perlonvatta 100g")
    expect(tetelek.textContent).not.toContain("Utánvét kezelési díj")
    const teljesites = screen.getByTestId("rendeles-teljesites")
    expect(teljesites.textContent).toContain("GLS házhozszállítás")
    expect(teljesites.textContent).toContain(
      "Szállítási cím: 1111 Budapest, Minta utca 12.",
    )
  })

  it("az összesítő a díjjal és Végösszeggel, nem Fizetett összeggel", () => {
    render(<RendelesReszletek rendeles={RENDELES} allapot={ALLAPOT} />)
    const osszesites =
      screen.getByTestId("rendeles-osszesites").textContent ?? ""
    expect(osszesites).toContain("Utánvét kezelési díj")
    expect(osszesites).toContain("Végösszeg")
    expect(osszesites).not.toContain("Fizetett összeg")
  })

  it("a kérdés a bolt címére megy, a rendelésszámmal; vissza a Rendeléseimhez", () => {
    render(<RendelesReszletek rendeles={RENDELES} allapot={ALLAPOT} />)
    expect(screen.getByTestId("rendeles-kerdes").getAttribute("href")).toBe(
      "mailto:webshop@acropora.hu?subject=Rendel%C3%A9s%20%231",
    )
    expect(
      screen.getByTestId("vissza-rendelesekhez").getAttribute("href"),
    ).toBe("/hu/account/orders")
  })

  it("állapot nélkül is áll, címke nélkül", () => {
    render(<RendelesReszletek rendeles={RENDELES} allapot={null} />)
    expect(screen.getByTestId("rendeles-szam")).toBeTruthy()
    expect(screen.queryByTestId("rendeles-allapot")).toBeNull()
  })
})

/**
 * A PÁR A RÉSZLETEK OLDALÁN (P4-2). MI PIROSIT: ha a pár felirata nem látszik;
 * ha nem a pár részleteire visz; ha pár nélkül is megjelenik valami.
 */
describe("egy leadásból két rendelés a részleteken", () => {
  it("megnevezi a párt, és a pár részleteire visz", () => {
    render(
      <RendelesReszletek
        rendeles={RENDELES}
        allapot={ALLAPOT}
        par={{ id: "order_4", felirat: "Egy leadásból: #4, bolti átvétel" }}
      />,
    )
    const link = screen.getByTestId("rendeles-kapcsolt")
    expect(link.textContent).toBe("Egy leadásból: #4, bolti átvétel")
    expect(link.getAttribute("href")).toContain(
      "/account/orders/details/order_4",
    )
  })

  it("pár nélkül nincs ilyen sor", () => {
    render(<RendelesReszletek rendeles={RENDELES} allapot={ALLAPOT} />)
    expect(screen.queryByTestId("rendeles-kapcsolt")).toBeNull()
  })
})

/*
  WHAT TURNS THIS RED (V0.3, the withdrawal block on the details page). The block drawn without the shop's answer (an
  older shop or a failure: a button or a legal line on a guess); the block missing when the shop answered; the fee line
  offered as a product to withdraw from (the block must take the product lines only, like the "Tételek" card).
*/
describe("az elállás blokk a rendelés részletein", () => {
  it("válasz nélkül (null, vagy nincs megadva) semmit nem rajzol", () => {
    const { unmount } = render(
      <RendelesReszletek rendeles={RENDELES} allapot={ALLAPOT as never} />,
    )
    expect(screen.queryByTestId("rendeles-elallas")).toBeNull()
    unmount()
    render(
      <RendelesReszletek
        rendeles={RENDELES}
        allapot={ALLAPOT as never}
        elallas={null}
      />,
    )
    expect(screen.queryByTestId("rendeles-elallas")).toBeNull()
  })

  it("a bolt válaszával a gombot adja, és csak a termék-tételeket, a díjsort nem", () => {
    render(
      <RendelesReszletek
        rendeles={RENDELES}
        allapot={ALLAPOT as never}
        elallas={{ liveAnimal: false, withdrawals: [] }}
      />,
    )
    expect(screen.getByTestId("rendeles-elallas-nyito")).toBeTruthy()
    fireEvent.click(screen.getByTestId("rendeles-elallas-nyito"))
    expect(screen.getByLabelText(/Aquavital Perlonvatta/)).toBeTruthy()
    expect(screen.queryByLabelText(/Utánvét kezelési díj/)).toBeNull()
  })

  // a jogi szöveg élő állatra még helyőrző: gomb nincs, és a helyőrző sora is elmarad (átállási terv E6)
  it("elő állatnál nincs gomb, és helyőrző sem látszik", () => {
    render(
      <RendelesReszletek
        rendeles={RENDELES}
        allapot={ALLAPOT as never}
        elallas={{ liveAnimal: true, withdrawals: [] }}
      />,
    )
    expect(screen.queryByTestId("rendeles-elallas-nyito")).toBeNull()
    expect(screen.queryByTestId("rendeles-elallas-elo-allat")).toBeNull()
    expect(document.body.textContent).not.toMatch(/KITÖLTENDŐ|TO BE FILLED/)
  })
})

// kártya f1e2f861: a 100%-os kupon fedezte, lemondott rendelés (teszt bolt, #336: "kifizetve" állt rajta)
describe("lemondott rendelés, amin pénz nem mozgott", () => {
  it("Lemondva, fizetési sor nélkül", () => {
    render(
      <RendelesReszletek
        rendeles={
          {
            ...(RENDELES as object),
            status: "canceled",
            payment_status: "captured",
            total: 0,
            items: [
              {
                id: "i1",
                title: "Haleledel",
                quantity: 1,
                total: 0,
                metadata: {},
              },
            ],
            shipping_methods: [{ name: "Bolti átvétel", total: 0 }],
          } as never
        }
        allapot={{ ...ALLAPOT, status: "closed_unsuccessfully" }}
      />,
    )
    expect(document.body.textContent).toContain("Lemondva")
    expect(document.body.textContent).not.toContain("Sikertelenül")
    expect(document.body.textContent).not.toContain("kifizetve")
    const osszesites = screen.getByTestId("rendeles-osszesites").textContent
    expect(osszesites).not.toContain("Fizetés")
    // "Fizetett összeg" does not contain "Fizetés": asked by name
    expect(osszesites).not.toContain("Fizetett összeg")
    expect(osszesites).toContain("Végösszeg")
  })
})

/*
  AZ AJANDEKKARTYA NEM CSOMAG (kartya 125456f5). MI PIROSIT: ha a csak ajandekkartyas rendeles "Szallitas" reszt,
  hianyzo szallitasi modot vagy szallitasi cimet ir; ha az arus rendelesnel barmelyik eltunik.
*/
describe("az ajándékkártya-rendelés a fiókban", () => {
  const kartya = {
    ...(RENDELES as object),
    items: [
      {
        id: "i1",
        title: "Ajándékkártya",
        product_title: "Ajándékkártya",
        quantity: 1,
        total: 10000,
        metadata: { acropora_line_item_kind: "gift_card" },
      },
    ],
    shipping_methods: [],
  }
  const teljesites = (rendeles: unknown) => {
    render(<RendelesReszletek rendeles={rendeles as never} allapot={ALLAPOT} />)
    return screen.getByTestId("rendeles-teljesites").textContent ?? ""
  }

  it("e-mailben küldjük, nincs szállítás és cím", () => {
    const szoveg = teljesites(kartya)
    expect(szoveg).toContain("Ajándékkártya")
    expect(szoveg).toContain("E-mailben küldjük")
    expect(szoveg).not.toContain("Szállítás")
    expect(szoveg).not.toContain("Minta utca")
  })

  it("lemondott kártyára nem írja, hogy küldjük", () => {
    for (const [status, uzleti] of [
      ["canceled", ALLAPOT.status],
      ["pending", "closed_unsuccessfully"],
    ]) {
      cleanup()
      render(
        <RendelesReszletek
          rendeles={{ ...kartya, status } as never}
          allapot={{ ...ALLAPOT, status: uzleti }}
        />,
      )
      expect(
        screen.getByTestId("rendeles-teljesites").textContent,
      ).not.toContain("E-mailben küldjük")
    }
  })

  it("az árus rendelés marad", () => {
    const szoveg = teljesites(RENDELES)
    expect(szoveg).toContain("Szállítás")
    expect(szoveg).toContain("GLS házhozszállítás")
    expect(szoveg).toContain("Minta utca")
  })
})

/** A CSOMAGPONT (kartya 976dcdf5, 10. lelet). MI PIROSIT: ha a fiok adatlapja csak a mod nevet mutatja, a pontot nem; ha pont nelkuli modnal is allit valamit. */
describe("a fiók adatlapja megnevezi az átvételi pontot", () => {
  afterEach(cleanup)

  const foxpost = {
    ...(RENDELES as unknown as Record<string, unknown>),
    shipping_methods: [
      {
        name: "Foxpost csomagpont",
        total: 1150,
        data: {
          foxpost_pickup_point: {
            name: "Budapest Árkád automata",
            address: "1106 Budapest, Örs vezér tere 25.",
          },
        },
      },
    ],
  } as never

  it("a mód neve alatt a pont neve és címe áll", () => {
    render(<RendelesReszletek rendeles={foxpost} allapot={ALLAPOT} />)
    expect(screen.getByTestId("rendeles-atveteli-pont").textContent).toBe(
      "Budapest Árkád automata, 1106 Budapest, Örs vezér tere 25.",
    )
  })

  it("házhozszállításnál nincs ilyen sor", () => {
    render(<RendelesReszletek rendeles={RENDELES} allapot={ALLAPOT} />)
    expect(screen.queryByTestId("rendeles-atveteli-pont")).toBeNull()
  })
})
