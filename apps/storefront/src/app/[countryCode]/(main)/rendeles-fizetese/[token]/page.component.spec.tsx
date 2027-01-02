import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ osszegzes: null as unknown }))
vi.mock("@lib/data/rendeles-fizetese", () => ({
  linkOsszegzes: vi.fn(async () => adat.osszegzes),
}))
vi.mock("@modules/rendeles-fizetese/components/link-fizetes", () => ({
  default: ({ osszeg, token }: { osszeg: number; token: string }) => (
    <div data-testid="link-fizetes" data-osszeg={osszeg} data-token={token} />
  ),
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))

import { translator } from "@lib/i18n/dictionary"
import { LINK_ALLAPOT_SZOVEG } from "@lib/util/rendeles-fizetese"

const hu = translator("hu")
import RendelesFizetesePage from "./page"

/**
 * A „RENDELÉS FIZETÉSE” LAP. Ami pirosit: egy nem fizetheto link (fizetett,
 * lejart, lecserelt) fizetesi mezot mutat; egy ismeretlen token nem 404; a
 * fizetendo osszeg, a tetelek vagy a vegyes kosar bolti rendelese hianyzik; a
 * hatarido nem budapesti nap.
 */
const osszegzes = (over: Record<string, unknown> = {}) => ({
  state: "open",
  amount: 21950,
  currency_code: "huf",
  // 22:30 UTC Budapesten mar masnap
  expires_at: "2026-10-11T22:30:00.000Z",
  paid_at: null,
  orders: [
    {
      display_id: 45,
      items: [{ title: "Hanna", quantity: 1, total: 3800 }],
      shipping: [{ name: "Foxpost", amount: 1150 }],
      total: 4950,
    },
    {
      display_id: 46,
      items: [{ title: "Bohóchal", quantity: 1, total: 17000 }],
      shipping: [],
      total: 17000,
    },
  ],
  ...over,
})
const lap = async () =>
  render(
    await RendelesFizetesePage({
      params: Promise.resolve({ countryCode: "hu", token: "t.s" }),
    }),
  )
const szoveg = () => document.body.textContent?.replace(/\s/g, " ") ?? ""

afterEach(() => cleanup())

describe("Rendelés fizetése lap", () => {
  it("nyitott link: osszeg, hatarnap, mindket rendeles tetelei, alatta a fizetes", async () => {
    adat.osszegzes = osszegzes()
    await lap()
    expect(
      screen.getByTestId("link-osszeg").textContent?.replace(/\s/g, " "),
    ).toBe("21 950 Ft")
    expect(szoveg()).toContain("Rendelés: #45 és #46")
    expect(szoveg()).toContain("A link 2026. október 12. végéig érvényes.")
    expect(szoveg()).toContain("Bolti átvételes rendelésed (#46)")
    expect(szoveg()).toContain("Bohóchal × 1")
    expect(screen.getByTestId("link-fizetes").getAttribute("data-osszeg")).toBe(
      "21950",
    )
    expect(screen.getByTestId("link-fizetes").getAttribute("data-token")).toBe(
      "t.s",
    )
  })

  it("fizetett, lejart, lecserelt: a mondat a teendovel, fizetesi mezo nelkul", async () => {
    for (const state of ["paid", "expired", "superseded"] as const) {
      adat.osszegzes = osszegzes({ state })
      await lap()
      expect(screen.getByTestId(`link-allapot-${state}`).textContent).toContain(
        hu(LINK_ALLAPOT_SZOVEG[state].cim),
      )
      expect(szoveg()).toContain(hu(LINK_ALLAPOT_SZOVEG[state].szoveg))
      expect(screen.queryByTestId("link-fizetes")).toBeNull()
      cleanup()
    }
  })

  it("a hatter probalkozas-korlatja (429): a vevo a sajat mondatat kapja, nem 404-et, es fizetesi mezo nincs", async () => {
    adat.osszegzes = "tul-sok-probalkozas"
    await lap()
    expect(screen.getByTestId("rendeles-fizetese-tul-sok")).toBeDefined()
    expect(szoveg()).toContain(
      "Túl sok próbálkozás. Próbáld újra pár perc múlva.",
    )
    expect(screen.queryByTestId("link-fizetes")).toBeNull()
  })

  it("egy ismeretlen token 404", async () => {
    adat.osszegzes = null
    await expect(lap()).rejects.toThrow("NEXT_NOT_FOUND")
  })
})

// PIROS, ha a kupon, a kartya vagy a pont sora hianyzik, vagy ha a tetel a kupon sora mellett mar csokkentve all
describe("Rendelés fizetése lap: a levonások sorai", () => {
  it("a tetel a kupon elotti aron, alatta a kedvezmeny, a kartya es a pont", async () => {
    adat.osszegzes = osszegzes({
      orders: [
        {
          display_id: 45,
          items: [
            { title: "Hanna", quantity: 1, total: 3420, original_total: 3800 },
          ],
          shipping: [{ name: "Foxpost", amount: 1150 }],
          total: 3770,
          discount: 380,
          gift_card: 500,
          points_credit: 100,
          refunded: 200,
        },
      ],
    })
    await lap()
    const sorok = screen
      .getAllByRole("listitem")
      .map((li) => (li.textContent ?? "").replace(/\s/g, " "))
    expect(sorok).toEqual([
      "Hanna × 13 800 Ft",
      "Szállítás: Foxpost1 150 Ft",
      "Kedvezmény-380 Ft",
      "Ajándékkártya-500 Ft",
      "Hűségpont-100 Ft",
      "Visszatérítve-200 Ft",
      "Végösszeg3 770 Ft",
    ])
  })
})

describe("a link for less than a card can pay", () => {
  afterEach(cleanup)

  it("no card field, a sentence on what to do instead", async () => {
    adat.osszegzes = osszegzes({ amount: 100, card_below_minimum: true })
    await lap()

    expect(screen.queryByTestId("link-fizetes")).toBeNull()
    expect(screen.getByTestId("link-minimum-alatt").textContent).toBe(
      hu("guestOrder.payLink.belowMinimum"),
    )
  })
})
