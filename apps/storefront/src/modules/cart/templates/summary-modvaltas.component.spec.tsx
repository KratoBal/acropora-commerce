import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))
vi.mock("@modules/checkout/components/discount-code", () => ({
  default: () => null,
}))
vi.mock("@modules/checkout/components/gift-card-code", () => ({
  default: () => null,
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

import { translator } from "@lib/i18n/dictionary"
import Summary from "./summary"
import { szallitasValasztoSorok } from "../components/szallitas-valaszto/sorok"

beforeEach(() => window.sessionStorage.clear())
afterEach(cleanup)

const t = translator("hu")

const opciok = [
  {
    id: "so_bolt",
    name: "Bolt",
    price_type: "flat",
    amount: 0,
    service_zone: { fulfillment_set: { type: "pickup" } },
  },
  {
    id: "so_gls_haz",
    name: "GLS házhoz",
    price_type: "calculated",
    service_zone: { fulfillment_set: { type: "shipping" } },
  },
  {
    id: "so_gls_pont",
    name: "GLS pont",
    price_type: "calculated",
    service_zone: { fulfillment_set: { type: "shipping" } },
  },
  {
    id: "so_fox",
    name: "Foxpost",
    price_type: "calculated",
    service_zone: { fulfillment_set: { type: "shipping" } },
  },
]
const osztaly = {
  foxpostOptionId: "so_fox",
  glsPont: [{ option_id: "so_gls_pont", heavy: false }],
  glsHaz: [{ option_id: "so_gls_haz", heavy: false }],
}
const hatarok = [
  { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
  { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
] as never

/** A shop's cart (gross prices, 27% VAT) with the goods total `resz`; `modDij` is the fee of a shipping method STILL ON THE CART (the earlier choice), or null for none. */
const kosar = (resz: number, modDij: number | null) => {
  const itemNet = resz / 1.27
  const itemTax = resz - itemNet
  const shipNet = (modDij ?? 0) / 1.27
  const shipTax = (modDij ?? 0) - shipNet
  return {
    id: "cart_1",
    currency_code: "huf",
    items: [{ id: "li_1", quantity: 1, metadata: null, total: resz }],
    item_subtotal: itemNet,
    item_tax_total: itemTax,
    shipping_subtotal: shipNet,
    shipping_tax_total: shipTax,
    original_shipping_total: modDij ?? 0,
    shipping_total: modDij ?? 0,
    tax_total: itemTax + shipTax,
    total: resz + (modDij ?? 0),
    shipping_methods:
      modDij === null ? [] : [{ id: "sm_1", shipping_option_id: "so_gls_haz" }],
  } as never
}

const rajzol = (resz: number, modDij: number | null) =>
  render(
    <Summary
      cart={kosar(resz, modDij)}
      szallitas={{
        sorok: szallitasValasztoSorok({
          opciok,
          osztaly,
          ingyenes: { sorok: hatarok, arukOsszege: resz },
          t,
          locale: "hu",
          penznem: "huf",
        }),
        csakBolti: false,
        szetvalasztott: false,
      }}
    />,
  )

const sz = (s: string | null) => (s ?? "").replace(/\s/g, " ")
const szallitas = () => sz(screen.getByTestId("cart-shipping").textContent)
const fizetendo = () =>
  Number(screen.getByTestId("cart-total").getAttribute("data-value"))
const afa = () =>
  Number(screen.getByTestId("cart-taxes").getAttribute("data-value"))
/** a valaszto sora a bolt opcioinak sorrendjeben: 0 bolt, 1 GLS haz, 2 GLS pont, 3 Foxpost */
const valaszt = (index: number) =>
  fireEvent.click(screen.getAllByTestId("szallitas-valaszto-radio")[index]!)
const afaRendben = (resz: number, dij: number) =>
  expect(afa()).toBeCloseTo(((resz + dij) * 27) / 127, 0)

/**
 * A KOSAR LAPI MODVALTAS MATRIXA (Balazs 2026-12-17 08:57 es 08:59, acrobot 75900-75903: "ha valtoztatok szemelyes atvetelre nem szamolja at az arat"; "semmi nincs kijelolve, megis Szallitas 3 500 Ft, Fizetendo 23 500").
 * A kosar kulon: a penztarbol visszalepve a kosarban a KORABBI mod (GLS 3 500 Ft) all, es a valaszto ezt nem erositi meg. MI PIROSIT: ha a kijelolt sor helyett a kosar regi modjanak dija all a Szallitas
 * sorban vagy a Fizetendo osszegben (egyik sem jo, a masik sem); ha kijeloles nelkul dij all; ha mod valtasakor a Fizetendo vagy az ado sor nem a kijelolt mod szerint mozog; ha az ingyenes kuszob felett dij all.
 */
describe.each([
  { nev: "a küszöb alatt (20 000 Ft)", resz: 20000, gls: 3500, fox: 1150 },
  { nev: "a küszöb felett (60 000 Ft)", resz: 60000, gls: 0, fox: 0 },
])("a kosár lapi módváltás $nev", ({ resz, gls, fox }) => {
  const modok = [
    { i: 0, dij: 0 },
    { i: 1, dij: gls },
    { i: 2, dij: gls },
    { i: 3, dij: fox },
  ]

  describe.each([
    { eset: "a kosárban nincs mód", modDij: null },
    { eset: "a kosárban a korábbi GLS áll", modDij: gls },
  ])("$eset", ({ modDij }) => {
    it("nothing chosen: no fee in the Szállítás row, Fizetendő is the goods total, the note says so", () => {
      rajzol(resz, modDij)
      expect(szallitas()).toBe("A pénztárban választod")
      expect(fizetendo()).toBe(resz)
      afaRendben(resz, 0)
      expect(screen.getByTestId("cart-total-note").textContent).toBe(
        "Szállítási díj nélkül",
      )
    })

    it("every mode in every order: Szállítás and Fizetendő follow the CHOSEN row", () => {
      rajzol(resz, modDij)
      for (const sorrend of [
        modok,
        [...modok].reverse(),
        [modok[2]!, modok[0]!, modok[3]!, modok[1]!],
      ])
        for (const mod of sorrend) {
          valaszt(mod.i)
          expect(szallitas()).toBe(mod.dij ? `${sz(fmt(mod.dij))}` : "Ingyenes")
          expect(fizetendo()).toBe(resz + mod.dij)
          afaRendben(resz, mod.dij)
          expect(screen.queryByTestId("cart-total-note")).toBeNull()
        }
    })

    it("the fixed bottom bar shows the same total as the summary", () => {
      rajzol(resz, modDij)
      valaszt(1)
      expect(sz(screen.getByTestId("cart-total-bar").textContent)).toBe(
        sz(fmt(resz + gls)),
      )
    })
  })
})

/** a bolt formatuma: ezres tagolas szokozzel (a node alapertelmezett magyar formatuma a negyjegyunel nem tagol) */
const fmt = (n: number) =>
  `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} Ft`

/**
 * THE FEE GOES WITH THE SHIPPING (acrobot 81171): back from the checkout with cash on delivery, the earlier method is still on the
 * cart and the selector does not confirm it. FAILS IF the fee row or its 450 Ft stays in Fizetendő, or the VAT keeps its VAT.
 */
describe("the cash-on-delivery fee while the method is not confirmed on the cart", () => {
  const dijas = () => {
    const alap = kosar(20000, 3500) as unknown as {
      items: unknown[]
      item_subtotal: number
      item_tax_total: number
      tax_total: number
      total: number
    }
    return {
      ...alap,
      items: [
        ...alap.items,
        {
          id: "li_dij",
          quantity: 1,
          metadata: {
            acropora_line_item_kind: "fee",
            fee_type: "cash_on_delivery",
          },
          total: 450,
          tax_total: (450 * 27) / 127,
        },
      ],
      item_subtotal: alap.item_subtotal + 450 / 1.27,
      item_tax_total: alap.item_tax_total + (450 * 27) / 127,
      tax_total: alap.tax_total + (450 * 27) / 127,
      total: alap.total + 450,
    } as never
  }

  it("is not shown and not counted, whatever row is chosen", () => {
    render(
      <Summary
        cart={dijas()}
        szallitas={{
          sorok: szallitasValasztoSorok({
            opciok,
            osztaly,
            ingyenes: { sorok: hatarok, arukOsszege: 20000 },
            t,
            locale: "hu",
            penznem: "huf",
          }),
          csakBolti: false,
          szetvalasztott: false,
        }}
      />,
    )
    expect(screen.queryByTestId("cart-cod-fee")).toBeNull()
    expect(fizetendo()).toBe(20000)
    afaRendben(20000, 0)
    valaszt(3)
    expect(screen.queryByTestId("cart-cod-fee")).toBeNull()
    expect(fizetendo()).toBe(21150)
    afaRendben(20000, 1150)
  })
})

/**
 * A GIFT CARD LARGER THAN WHAT IS LEFT (barracuda, #1243): 20 000 Ft goods, 3 500 Ft shipping of the earlier method, 450 Ft fee and a
 * 22 000 Ft card. FAILS IF Fizetendő goes below zero, or the card row shows more than it uses.
 */
describe("a gift card against the page's own sums", () => {
  it("shows what the card uses, and zero to pay", () => {
    const alap = kosar(20000, 3500) as unknown as Record<string, unknown>
    render(
      <Summary
        cart={
          {
            ...alap,
            // the backend applied the card up to its own total: 23 500 of the 22 000 it holds
            credit_line_total: 22000,
            total: 23500 - 22000,
          } as never
        }
        szallitas={{
          sorok: szallitasValasztoSorok({
            opciok,
            osztaly,
            ingyenes: { sorok: hatarok, arukOsszege: 20000 },
            t,
            locale: "hu",
            penznem: "huf",
          }),
          csakBolti: false,
          szetvalasztott: false,
        }}
      />,
    )
    expect(fizetendo()).toBe(0)
    expect(screen.getByTestId("cart-gift-card").getAttribute("data-value")).toBe(
      "20000",
    )
    // with a row chosen the fee of that row is due again, and the card covers what it can of it
    valaszt(3)
    expect(fizetendo()).toBe(0)
    expect(screen.getByTestId("cart-gift-card").getAttribute("data-value")).toBe(
      "21150",
    )
  })
})
