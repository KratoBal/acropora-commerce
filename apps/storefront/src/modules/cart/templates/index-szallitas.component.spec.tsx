import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { translator } from "@lib/i18n/dictionary"

const nincs = vi.hoisted(() => () => ({ default: () => null }))
vi.mock("../components/pickup-notice", nincs)
vi.mock("../components/pickup-notice/split-notice", nincs)
vi.mock("../components/elkelt-ertesites", nincs)
vi.mock("../components/foglalas-sorok", nincs)
vi.mock("../components/empty-cart-message", nincs)
vi.mock("../components/sign-in-prompt", nincs)
vi.mock("./items", nincs)

const kapott = vi.hoisted(() => ({
  summary: null as null | Record<string, unknown>,
  atvetel: null as null | Record<string, unknown>,
}))
vi.mock("./summary", () => ({
  default: (p: Record<string, unknown>) => {
    kapott.summary = p
    return null
  },
}))
vi.mock("../components/atvetel-fizetes", () => ({
  default: (p: Record<string, unknown>) => {
    kapott.atvetel = p
    return null
  },
}))

import CartTemplate from "./index"

afterEach(() => {
  cleanup()
  kapott.summary = null
  kapott.atvetel = null
})

const KOSAR = {
  id: "cart_1",
  currency_code: "huf",
  region: { id: "reg" },
  items: [{ id: "i1", quantity: 1 }],
} as never

const OPCIOK = [
  {
    id: "so_bolt",
    name: "Bolt",
    price_type: "flat",
    amount: 0,
    service_zone: { fulfillment_set: { type: "pickup" } },
  },
  {
    id: "so_fox",
    name: "Foxpost",
    price_type: "calculated",
    service_zone: { fulfillment_set: { type: "shipping" } },
  },
]
const OSZTALY = { foxpostOptionId: "so_fox", glsPont: [], glsHaz: [] }
const A2 = {
  szallitas: {
    sorok: [{ role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 }],
    arukOsszege: 1000,
  },
  t: translator("hu"),
} as never

const rajzol = (props: Record<string, unknown>) =>
  render(
    <CartTemplate
      cart={KOSAR}
      customer={null}
      countryCode="hu"
      szallitasiOpciok={OPCIOK as never}
      szallitasiOsztaly={OSZTALY as never}
      {...props}
    />,
  )

/**
 * A SZALLITASI VALASZTO BEKOTESE A KOSAR SABLONBAN (A v2, acrobot 73256 "(A)"): az oldal dont, a sablon a bolt opcioibol kepezi a sorokat, es az "Atvetel" resz a valasztoba olvad. MI PIROSIT: ha a kapcsolo nelkul (nincs `a2`) valaszto
 * keszul vagy az Atvetel resz eltunik; ha az A v2-ben nincs sor a bolt valasza alapjan; ha a bolt nem valaszolt (nincs opcio), es mégis eltunik az Atvetel doboz; ha a ket opcios kosar csakBolti-nak szamit.
 */
describe("a kosar sablon szallitasi valasztoja", () => {
  it("without the A v2 data: no chooser, the Átvétel part stays", () => {
    rajzol({})
    expect(kapott.summary?.szallitas).toBeUndefined()
    expect(kapott.atvetel?.atvetelNelkul).toBe(false)
  })

  it("with the A v2 data: the rows come from the shop's options, the Átvétel part melts into the chooser", () => {
    rajzol({ a2: A2 })
    const sz = kapott.summary?.szallitas as {
      sorok: { azonosito: string }[]
      csakBolti: boolean
      szetvalasztott: boolean
    }
    expect(sz.sorok.map((s) => s.azonosito)).toEqual(["so_bolt", "so_fox"])
    expect(sz.csakBolti).toBe(false)
    expect(kapott.atvetel?.atvetelNelkul).toBe(true)
  })

  it("the shop did not answer: no chooser and the Átvétel box stays", () => {
    rajzol({ a2: A2, szallitasiOpciok: null })
    expect(kapott.summary?.szallitas).toBeUndefined()
    expect(kapott.atvetel?.atvetelNelkul).toBe(false)
  })

  it("only the pickup option (a live-animal cart): the chooser is pickup-only", () => {
    rajzol({ a2: A2, szallitasiOpciok: [OPCIOK[0]] })
    const sz = kapott.summary?.szallitas as { csakBolti: boolean }
    expect(sz.csakBolti).toBe(true)
  })
})
