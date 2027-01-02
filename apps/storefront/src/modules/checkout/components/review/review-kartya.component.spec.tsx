import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const lepes = vi.hoisted(() => ({ ertek: "step=review&fizetes=stripe" }))
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(lepes.ertek),
  useParams: () => ({ countryCode: "hu" }),
  useRouter: () => ({ push: vi.fn() }),
  unstable_rethrow: vi.fn(),
}))
// a vegyes kosar Stripe-utjanak szerver-muveletei (a `server-only` orzo miatt mock)
vi.mock("@lib/data/stripe", () => ({
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))
vi.mock("@lib/data/cart", () => ({ placeOrder: vi.fn() }))
vi.mock("@stripe/react-stripe-js", () => ({
  useElements: () => null,
  useStripe: () => null,
}))

import Review from "./index"
import { MEGRENDEL_GOMB_FELIRAT } from "@lib/util/megrendeles"

afterEach(() => {
  cleanup()
  lepes.ertek = "step=review&fizetes=stripe"
})

const kosar = {
  id: "cart-1",
  email: "vevo@example.test",
  shipping_address: { id: "addr-1", country_code: "hu" },
  billing_address: { id: "addr-2", country_code: "hu" },
  shipping_methods: [{ id: "sm-1" }],
  payment_collection: { id: "pc-1", payment_sessions: [] },
} as unknown as HttpTypes.StoreCart

/**
 * NO GREY ORDER BUTTON WITHOUT A WORD (measured 2027-01-02: a telephone order's cart has no billing address, and the button stood grey).
 * WHAT TURNS IT RED: a cart that still owes a step shows the button, or does not say which step, or gives no way there.
 */
describe("egy hiányzó lépés az ellenőrzésnél", () => {
  it.each([
    [
      { billing_address: null },
      /add meg a címedet és a számlázási adatodat/,
      "address",
    ],
    [{ shipping_methods: [] }, /válassz szállítási módot/, "delivery"],
    [{ payment_collection: undefined }, /válassz fizetési módot/, "payment"],
  ])("%o: kimondja, és odavisz", (over, mondat, cel) => {
    render(
      <Review
        cart={{ ...kosar, ...over } as HttpTypes.StoreCart}
        fizetesiSzerep={null}
      />,
    )
    expect(screen.queryByTestId("submit-order-button")).toBeNull()
    expect(screen.getByRole("status")).toHaveTextContent(mondat)
    expect(screen.getByTestId("hianyzo-lepes-gomb")).toHaveAttribute(
      "href",
      expect.stringContaining(`/checkout?step=${cel}`),
    )
  })
})

/**
 * AZ ELLENORZES LEPESE ES A KARTYAS VALASZTAS. MI PIROSIT: ha a fizetesi lepes
 * jelzese nem jut el a gombig; ha a megszunt SimplePay `fizetes=kartya`
 * jelzese meg mindig gombot adna.
 */
describe("az ellenőrzés lépése", () => {
  it("a megszűnt kártyás jelzés nem ad leadó gombot, és jelzés nélkül sincs", () => {
    for (const ertek of ["step=review&fizetes=kartya", "step=review"]) {
      lepes.ertek = ertek
      render(<Review cart={kosar} fizetesiSzerep={null} />)
      expect(screen.queryByText(MEGRENDEL_GOMB_FELIRAT)).toBeNull()
      expect(screen.getByTestId("hianyzo-lepes-gomb")).toHaveAttribute(
        "href",
        expect.stringContaining("/checkout?step=payment"),
      )
      cleanup()
    }
  })

  /*
    VEGYES KOSÁR, STRIPE (Balázs 2026-10-01): a fizetési lépés `fizetes=stripe`
    jelzése a közös Stripe-fizetés gombjához visz. MI PIROSÍT: ha a jelzés nem
    jutna el a gombig (a vevő a „Válassz fizetési módot” tiltott gombját látná).
  */
  it("a Stripe-jelzésre a közös Stripe-fizetés gombja áll", () => {
    lepes.ertek = "step=review&fizetes=stripe"
    render(<Review cart={kosar} fizetesiSzerep={null} />)
    expect(screen.getByTestId("submit-order-button")).toHaveTextContent(
      MEGRENDEL_GOMB_FELIRAT,
    )
  })
})

/**
 * A KÉT RENDELÉS SÁVJA A TÉNYLEGES LEADÁS GOMBJA FÖLÖTT (acrobot 40266): az
 * ellenőrzés lépésben áll a megrendelés gomb. MI PIROSÍT: ha a sáv a gomb után
 * állna, vagy a lépés nem rajzolná ki a kapott sávot, vagy kapu nélkül (zárt
 * lépésben) is látszana.
 */
describe("a sáv az ellenőrzés lépésben", () => {
  const sav = <section data-testid="split-notice">két rendelés</section>

  it("a megerősítő mondat ÉS a gomb előtt áll", () => {
    lepes.ertek = "step=review&fizetes=stripe"
    render(<Review cart={kosar} fizetesiSzerep={null} ertesites={sav} />)
    const savElem = screen.getByTestId("split-notice")
    const mondat = screen.getByTestId("aszf-mondat")
    const gomb = screen.getByTestId("submit-order-button")
    expect(
      savElem.compareDocumentPosition(mondat) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      savElem.compareDocumentPosition(gomb) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it("zárt lépésben (nem az ellenőrzés) a sáv sem látszik", () => {
    lepes.ertek = "step=delivery"
    render(<Review cart={kosar} fizetesiSzerep={null} ertesites={sav} />)
    expect(screen.queryByTestId("split-notice")).toBeNull()
  })

  it("sáv nélkül nincs üres doboz sem", () => {
    lepes.ertek = "step=review&fizetes=stripe"
    const { container } = render(<Review cart={kosar} fizetesiSzerep={null} />)
    expect(container.querySelector('[data-testid="split-notice"]')).toBeNull()
  })
})

/*
  CSAK AJÁNDÉKKÁRTYA A KOSÁRBAN (fc2b3d19, S4): nincs szállítási mód, mert nincs mit szállítani, és a leadó gomb mégis ott áll. MI
  PIROSÍT: a kártya-kosár szállítási módra vár (a vevő nem tud rendelni), vagy egy ÁRUS kosár szállítási mód nélkül is gombot kap.
*/
describe("az ellenőrzés lépése szállítás nélkül", () => {
  const kartyaSor = {
    id: "li-1",
    metadata: { acropora_line_item_kind: "gift_card" },
  }
  it("a kártya-kosár szállítási mód nélkül is leadható", () => {
    render(
      <Review
        cart={{ ...kosar, shipping_methods: [], items: [kartyaSor] } as never}
        fizetesiSzerep={null}
      />,
    )
    expect(screen.getByTestId("submit-order-button")).toHaveTextContent(
      MEGRENDEL_GOMB_FELIRAT,
    )
  })
  it("az árus kosár szállítási mód nélkül nem", () => {
    render(
      <Review
        cart={
          {
            ...kosar,
            shipping_methods: [],
            items: [{ id: "li-2", metadata: {} }],
          } as never
        }
        fizetesiSzerep={null}
      />,
    )
    expect(screen.queryByTestId("submit-order-button")).toBeNull()
  })
})

/**
 * THE LAST STEP'S TERMS SENTENCE (test shop walk, 2026-12-24): the starter's sentence named a document the shop does not have. The last
 * step says what the card path says: in test mode the test note, otherwise the accepted sentence with its two links.
 */
describe("the terms sentence of the last step", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("says the accepted sentence with its two links, and not the starter's", () => {
    vi.stubEnv("NEXT_PUBLIC_LEGAL_GATE_MODE", "")
    render(<Review cart={kosar} fizetesiSzerep={null} />)
    const mondat = screen.getByTestId("aszf-mondat")
    expect(mondat.querySelectorAll("a")).toHaveLength(2)
    expect(document.body.textContent).not.toContain("visszaküldési szabályzat")
  })

  it("in test mode says the test note instead, as the card path does", () => {
    vi.stubEnv("NEXT_PUBLIC_LEGAL_GATE_MODE", "test")
    vi.stubEnv("NEXT_PUBLIC_BASE_URL", "https://shop-staging.acropora.hu")
    render(<Review cart={kosar} fizetesiSzerep={null} />)
    expect(screen.getByTestId("jogi-teszt-figyelmeztetes")).toBeInTheDocument()
    expect(screen.queryByTestId("aszf-mondat")).toBeNull()
  })
})
