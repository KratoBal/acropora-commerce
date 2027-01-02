import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))
// the code fields are not under test here
vi.mock("@modules/checkout/components/discount-code", () => ({
  default: () => null,
}))
// the card field only shows what the page hands it
vi.mock("@modules/checkout/components/gift-card-code", () => ({
  default: ({ osszeg, bekeres }: { osszeg?: number; bekeres?: boolean }) => (
    <span
      data-testid="kartya-mezo"
      data-value={osszeg}
      data-bekeres={String(bekeres)}
    />
  ),
}))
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

import { megerositettKosar } from "@lib/util/szallitas-megerosites-teszt"
import Summary from "./summary"

afterEach(cleanup)

const kosar = (over: Record<string, unknown> = {}) =>
  ({
    id: "cart_1",
    currency_code: "huf",
    item_subtotal: 99213,
    item_tax_total: 26787,
    shipping_subtotal: 0,
    shipping_tax_total: 0,
    tax_total: 26787,
    total: 126000,
    shipping_methods: [],
    ...over,
  }) as never

/**
 * A KOSAR ÖSSZEGZÉSE. MI PIROSIT: ha szállítási mód nélkül "0 Ft" állna a szállításnál (Balázs, 2026-12-14: ez ingyenesnek látszik, holott még nem választott); ha a választott mód
 * ára eltűnne; ha a fő gomb nem a nagy narancs szerepét viselné (a fehér a narancson csak nagy szövegnél AA); ha az összegzés címe talpas lenne.
 */
describe("a kosár összegzése", () => {
  it("mód nélkül a szállítás sora azt mondja, hogy a pénztárban választod, nem 0 Ft-ot", () => {
    render(<Summary cart={kosar()} />)
    const sor = screen.getByTestId("cart-shipping")
    expect(sor.textContent).toBe("A pénztárban választod")
    expect(sor.textContent).not.toMatch(/0\s?Ft/)
  })

  it("mód nélkül a fizetendő mellett ott áll, hogy szállítási díj nélküli összeg; választott móddal nem", () => {
    render(<Summary cart={kosar()} />)
    expect(screen.getByTestId("cart-total-note").textContent).toBe(
      "Szállítási díj nélkül",
    )
    cleanup()
    render(<Summary cart={kosar({ shipping_methods: [{ id: "sm_1" }] })} />)
    expect(screen.queryByTestId("cart-total-note")).toBeNull()
  })

  it("választott móddal a szállítás ára áll, a jelölők megmaradnak", () => {
    render(
      <Summary
        cart={kosar({
          shipping_methods: [{ id: "sm_1" }],
          shipping_subtotal: 905.51,
          shipping_tax_total: 244.49,
          total: 127150,
        })}
      />,
    )
    const sor = screen.getByTestId("cart-shipping")
    expect(sor.textContent).toMatch(/1\s?150\s?Ft/)
    expect(sor.getAttribute("data-value")).toBe("1150")
    expect(screen.getByTestId("cart-subtotal").getAttribute("data-value")).toBe(
      "126000",
    )
  })

  it("a végösszeg változását bejelenti a felolvasó (aria-live), a fő gomb a közös fő gomb osztály", () => {
    render(<Summary cart={kosar()} />)
    const osszeg = screen.getByTestId("cart-total")
    expect(osszeg.getAttribute("aria-live")).toBe("polite")
    expect(osszeg.className).toContain("font-num")
    expect(osszeg.className).toContain("text-price-total")
    const gomb = screen.getByTestId("checkout-button")
    expect(gomb.className).toContain("bg-tk-accent")
    expect(gomb.className).toContain("text-button")
    expect(gomb.className).not.toContain("bg-acr-navy")
  })

  it("telefonon a végösszeg és a gomb a képernyő aljára rögzített sávban áll (egyetlen gomb-elem), asztalon a kártyában", () => {
    render(<Summary cart={kosar()} />)
    const sav = screen.getByTestId("checkout-button").parentElement!
    expect(sav.className).toContain("fixed")
    expect(sav.className).toContain("bottom-0")
    expect(sav.className).toContain("small:static")
    expect(screen.getAllByTestId("checkout-button")).toHaveLength(1)
    const savOsszeg = screen.getByTestId("cart-total-bar")
    expect(savOsszeg.textContent).toMatch(/126\s?000\s?Ft/)
    expect(savOsszeg.getAttribute("aria-hidden")).toBe("true")
    expect(savOsszeg.className).toContain("small:hidden")
  })
})

/*
  BALÁZS KÉPE (2026-12-14, 0a1b0ee6): a kosár összegzésében a Részösszeg 126 450 Ft volt egy 126 000 Ft-os termékre, mert a 450 Ft-os
  utánvét-díj tételként benne ült. MI PIROSIT: a díj a részösszegben marad; a díj nem kap saját sort.
*/
describe("az utánvét díja a kosár összegzésében", () => {
  it("a részösszeg a termék, a díj külön sor, a fizetendő a total", () => {
    render(
      <Summary
        cart={kosar({
          item_subtotal: 99566.93,
          item_tax_total: 26883.07,
          total: 126450,
          // the fee is there because the cart has the method it was chosen for
          shipping_methods: [{ id: "sm_1" }],
          items: [
            {
              metadata: {
                acropora_line_item_kind: "fee",
                fee_type: "cash_on_delivery",
              },
              total: 450,
            },
            { metadata: null, total: 126000 },
          ],
        })}
      />,
    )
    expect(screen.getByTestId("cart-subtotal").getAttribute("data-value")).toBe(
      "126000",
    )
    expect(screen.getByTestId("cart-cod-fee").getAttribute("data-value")).toBe(
      "450",
    )
  })

  // the reader went back from the checkout: the method on the cart is gone or not counted, so its fee is not either
  it("where the shipping is chosen at the checkout, the fee is neither shown nor counted", () => {
    render(
      <Summary
        cart={kosar({
          item_subtotal: 99566.93,
          item_tax_total: 26883.07,
          tax_total: 26883.07,
          total: 126450,
          items: [
            {
              metadata: {
                acropora_line_item_kind: "fee",
                fee_type: "cash_on_delivery",
              },
              total: 450,
              tax_total: 95.67,
            },
            { metadata: null, total: 126000, tax_total: 26787.4 },
          ],
        })}
      />,
    )
    expect(screen.getByTestId("cart-shipping").textContent).toBe(
      "A pénztárban választod",
    )
    expect(screen.queryByTestId("cart-cod-fee")).toBeNull()
    expect(screen.getByTestId("cart-total").getAttribute("data-value")).toBe(
      "126000",
    )
    expect(
      Number(screen.getByTestId("cart-taxes").getAttribute("data-value")),
    ).toBeCloseTo(26787.4, 1)
    expect(screen.getByTestId("cart-subtotal").getAttribute("data-value")).toBe(
      "126000",
    )
  })

  /*
    A SZALLITASI MOD VALASZTOJA AZ OSSZEGZESBEN (A v2, acrobot 73256 "(A)": elovalasztas, bolti iras nelkul). MI PIROSIT: ha a valaszto kapcsolo nelkul megjelenik; ha a valasztas a "Szallitas" sort nem mozditja; ha a bolti atvetel nem
    "Ingyenes"; ha egy szamolt arnak kitalalt osszeg jut; ha a valasztast nem jegyzi meg a munkamenetben (a penztar ebbol olvas); ha egy MASIK kosar valasztasat olvassa; ha csak elo allat van, es nem all be az egyetlen mod; ha mar van szallitasi mod a kosaron, es a valaszto
    meg ott van.
  */
  const sorok = [
    {
      azonosito: "so_bolt",
      nev: "Bolti átvétel",
      alsor: "Ingyenes · cím",
      alsor2: "Kedd-Péntek 10-18",
      jobb: { tipus: "ingyenes" as const, szoveg: "Ingyenes" },
      bolti: true,
      dij: 0,
    },
    {
      azonosito: "so_fox",
      nev: "Foxpost csomagpont",
      alsor: "30 000 Ft-tól ingyenes; a díjat a cím megadása után mutatjuk",
      jobb: null,
      bolti: false,
      dij: null,
    },
  ]
  const szallitas = (over: Record<string, unknown> = {}) => ({
    sorok,
    csakBolti: false,
    szetvalasztott: false,
    ...over,
  })

  describe("a szállítási mód választója", () => {
    beforeEach(() => window.sessionStorage.clear())

    it("the pickup hours stand on their own line under the address", () => {
      render(<Summary cart={kosar()} szallitas={szallitas()} />)
      expect(screen.getAllByTestId("szallitas-valaszto-alsor2")).toHaveLength(1)
      expect(screen.getByTestId("szallitas-valaszto-alsor2").textContent).toBe(
        "Kedd-Péntek 10-18",
      )
    })

    it("without the A v2 data there is no chooser (the summary as before)", () => {
      render(<Summary cart={kosar()} />)
      expect(screen.queryByTestId("szallitas-valaszto")).toBeNull()
    })

    it("shows the options; nothing chosen reads 'A pénztárban választod'", () => {
      render(<Summary cart={kosar()} szallitas={szallitas()} />)
      expect(screen.getAllByTestId("szallitas-valaszto-sor")).toHaveLength(2)
      expect(screen.getByTestId("cart-shipping").textContent).toBe(
        "A pénztárban választod",
      )
    })

    it("choosing pickup reads Ingyenes, remembers it for this cart, and writes nothing else", () => {
      render(<Summary cart={kosar()} szallitas={szallitas()} />)
      fireEvent.click(screen.getAllByTestId("szallitas-valaszto-radio")[0]!)
      expect(screen.getByTestId("cart-shipping").textContent).toBe("Ingyenes")
      expect(
        JSON.parse(window.sessionStorage.getItem("acropora.szallitas.eloval")!),
      ).toEqual({ kosar: "cart_1", opcio: "so_bolt", tetelek: "" })
    })

    it("choosing a calculated-price mode does not invent a number: 'Az ár a pénztárban látszik'", () => {
      render(<Summary cart={kosar()} szallitas={szallitas()} />)
      fireEvent.click(screen.getAllByTestId("szallitas-valaszto-radio")[1]!)
      expect(screen.getByTestId("cart-shipping").textContent).toBe(
        "Az ár a pénztárban látszik",
      )
    })

    it("restores this cart's earlier choice, and ignores another cart's", () => {
      window.sessionStorage.setItem(
        "acropora.szallitas.eloval",
        JSON.stringify({ kosar: "cart_1", opcio: "so_fox", tetelek: "" }),
      )
      const { unmount } = render(
        <Summary cart={kosar()} szallitas={szallitas()} />,
      )
      expect(
        (
          screen.getAllByTestId(
            "szallitas-valaszto-radio",
          )[1] as HTMLInputElement
        ).checked,
      ).toBe(true)
      unmount()
      window.sessionStorage.setItem(
        "acropora.szallitas.eloval",
        JSON.stringify({ kosar: "masik", opcio: "so_fox", tetelek: "" }),
      )
      render(<Summary cart={kosar()} szallitas={szallitas()} />)
      expect(
        (
          screen.getAllByTestId(
            "szallitas-valaszto-radio",
          )[1] as HTMLInputElement
        ).checked,
      ).toBe(false)
    })

    // acrobot 75794: a termek torlese + uj termek utan a korabbi elovalasztas nem jelolheto ki a vevo helyett
    it("an earlier choice made for DIFFERENT items is not restored", () => {
      window.sessionStorage.setItem(
        "acropora.szallitas.eloval",
        JSON.stringify({
          kosar: "cart_1",
          opcio: "so_fox",
          tetelek: "li_regi:1",
        }),
      )
      render(<Summary cart={kosar()} szallitas={szallitas()} />)
      expect(
        screen
          .getAllByTestId("szallitas-valaszto-radio")
          .some((r) => (r as HTMLInputElement).checked),
      ).toBe(false)
    })

    it("a live-animal-only cart has the single pickup mode preselected, and says so", () => {
      render(
        <Summary
          cart={kosar()}
          szallitas={szallitas({ sorok: [sorok[0]], csakBolti: true })}
        />,
      )
      expect(
        (
          screen.getAllByTestId(
            "szallitas-valaszto-radio",
          )[0] as HTMLInputElement
        ).checked,
      ).toBe(true)
      expect(screen.getByTestId("cart-shipping").textContent).toBe("Ingyenes")
    })

    it("a mixed cart says the courier choice is for the order to be shipped", () => {
      render(
        <Summary
          cart={kosar()}
          szallitas={szallitas({ szetvalasztott: true })}
        />,
      )
      expect(screen.getByTestId("cart-shipping").textContent).toBe(
        "A pénztárban választod (a kiszállítandó rendelésre)",
      )
    })

    it("once the cart has a shipping method the chooser is gone and its price shows", () => {
      render(
        <Summary
          cart={megerositettKosar(
            kosar({
              shipping_methods: [{ id: "sm_1", shipping_option_id: "so_fox" }],
              shipping_subtotal: 1150,
            }),
          )}
          szallitas={szallitas()}
        />,
      )
      expect(screen.queryByTestId("szallitas-valaszto")).toBeNull()
    })
  })
})

/**
 * A KOSAR GOMBJA A SZALLITASI LEPESRE VISZ, HA A MOD NEM MEGEROSITETT (acrobot 75523/75530: Balazs a kosar gombjat nyomta vegig, es a fizetesi lepesen mar egy mod allt, amit nem o valasztott). MI PIROSIT: ha a
 * kosarban allo, de megerositetlen mod mellett a gomb a FIZETESI lepesre vinne; ha a megerositett mod mellett is a szallitasira vinne (a vevo valasztott); ha a cim hianyaban nem a cim lepesre; ha a megerositetlen
 * modnal a kosar lap valasztoja eltunne (a vevo itt nem tudna valasztani).
 */
describe("a kosár gombja és a szállítási mód megerősítése", () => {
  const teljes = (over: Record<string, unknown> = {}) =>
    kosar({
      email: "proba@example.com",
      shipping_address: { address_1: "Fő utca 1." },
      billing_address: { address_1: "Fő utca 1." },
      shipping_methods: [{ id: "sm_1", shipping_option_id: "so_fox" }],
      ...over,
    })
  const cel = () => screen.getByTestId("checkout-button").getAttribute("href")

  beforeEach(() => window.sessionStorage.clear())

  it("an unconfirmed method in the cart leads to the DELIVERY step", () => {
    render(<Summary cart={teljes()} />)
    expect(cel()).toBe("/checkout?step=delivery")
  })

  it("a confirmed method may skip to the payment step", async () => {
    render(<Summary cart={megerositettKosar(teljes())} />)
    await waitFor(() => expect(cel()).toBe("/checkout?step=payment"))
  })

  it("no address leads to the address step, whatever the method", () => {
    render(<Summary cart={teljes({ shipping_address: undefined })} />)
    expect(cel()).toBe("/checkout?step=address")
  })

  it("no billing address (a cart a colleague put together) leads to the address step too", () => {
    render(<Summary cart={teljes({ billing_address: null })} />)
    expect(cel()).toBe("/checkout?step=address")
  })

  it("an unconfirmed method leaves the cart page's chooser in place", () => {
    render(
      <Summary
        cart={teljes()}
        szallitas={{
          sorok: [
            { azonosito: "so_fox", cim: "Foxpost", jobb: null },
            { azonosito: "so_gls", cim: "GLS házhoz", jobb: null },
          ] as never,
          csakBolti: false,
          szetvalasztott: false,
        }}
      />,
    )
    expect(screen.getByTestId("szallitas-valaszto")).toBeTruthy()
  })

  it("with a browser that forbids site data the visitor's own choice still opens the payment step (memory fallback)", async () => {
    const { vi: vitest } = await import("vitest")
    const { mentMegerositest, torolMegerositesMemoriat } =
      await import("@lib/util/szallitas-megerosites")
    const dobo = {
      getItem: () => {
        throw new Error("tiltott")
      },
      setItem: () => {
        throw new Error("tiltott")
      },
      removeItem: () => {},
    }
    vitest.spyOn(Storage.prototype, "getItem").mockImplementation(dobo.getItem)
    vitest.spyOn(Storage.prototype, "setItem").mockImplementation(dobo.setItem)
    try {
      mentMegerositest(dobo, "cart_1", "so_fox", "")
      render(<Summary cart={teljes()} />)
      await waitFor(() => expect(cel()).toBe("/checkout?step=payment"))
    } finally {
      vitest.restoreAllMocks()
      torolMegerositesMemoriat()
    }
  })
})

/**
 * A KÁRTYA NAGYOBB, MINT AMIT A LAP SZÁMOL (teszt 2026-12-25: a mező -11 500-at, az összegzés sora -8 000-et mondott). MI
 * PIROSÍT: a kód-mező a kosár nyers jóváírását írja ki, nem az összegzés sorának számát.
 */
describe("the points on the cart page", () => {
  it("their own row, and not under the gift card's name", () => {
    render(
      <Summary
        cart={kosar({
          credit_line_total: 5000,
          credit_lines: [{ reference: "loyalty_points", amount: 5000 }],
        })}
      />,
    )
    expect(screen.getByTestId("cart-points").dataset.value).toBe("5000")
    expect(screen.queryByTestId("cart-gift-card")).toBeNull()
  })
})

describe("az ajándékkártya két helye", () => {
  // MI PIROSIT: ha a kosár lapja a kártya kódját kérné be (ott a bolton kívüli szkriptek is futnak)
  it("a kosár lapja a kódot nem kéri be", () => {
    render(<Summary cart={kosar()} />)
    expect(screen.getByTestId("kartya-mezo").dataset.bekeres).toBe("false")
  })

  it("ugyanazt a számot írja ki", () => {
    render(
      <Summary
        cart={kosar({
          item_subtotal: 6299,
          item_tax_total: 1701,
          tax_total: 1701,
          credit_line_total: 11500,
          total: -3500,
        })}
      />,
    )
    const sor = screen.getByTestId("cart-gift-card").getAttribute("data-value")
    expect(sor).toBe("8000")
    expect(screen.getByTestId("kartya-mezo").getAttribute("data-value")).toBe(
      sor,
    )
  })
})

// card 125456f5: a gift card goes by e-mail, so the cart says nothing about shipping and its button skips the delivery step
describe("a csak ajándékkártyás kosár összegzése", () => {
  const kartya = {
    items: [
      {
        id: "li_1",
        metadata: { acropora_line_item_kind: "gift_card" },
      },
    ],
  }

  it("no shipping row and no 'without shipping' note", () => {
    render(<Summary cart={kosar(kartya)} />)
    expect(screen.queryByTestId("cart-shipping")).toBeNull()
    expect(screen.queryByTestId("cart-total-note")).toBeNull()
    expect(document.body.textContent).not.toContain("Szállítás")
  })

  it("with the address given the button goes to payment, without it to the address", () => {
    render(
      <Summary
        cart={kosar({
          ...kartya,
          email: "a@example.test",
          shipping_address: { address_1: "Fő utca 1." },
          billing_address: { address_1: "Fő utca 1." },
        })}
      />,
    )
    expect(screen.getByTestId("checkout-button").closest("a")).toHaveAttribute(
      "href",
      "/checkout?step=payment",
    )
    cleanup()
    render(<Summary cart={kosar(kartya)} />)
    expect(screen.getByTestId("checkout-button").closest("a")).toHaveAttribute(
      "href",
      "/checkout?step=address",
    )
  })
})
