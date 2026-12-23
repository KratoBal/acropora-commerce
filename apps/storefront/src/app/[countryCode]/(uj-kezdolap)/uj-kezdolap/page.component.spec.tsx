import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  kezdolapTartalom: vi.fn(),
  kategoriaOszlop: vi.fn(),
  veletlenValogatas: vi.fn(),
  mostErkezett: vi.fn(),
  regiMetaadat: vi.fn(),
}))
vi.mock("@lib/data/kezdolap-tartalom", () => ({
  kezdolapTartalom: adat.kezdolapTartalom,
}))
vi.mock("@lib/data/uj-kezdolap", () => ({
  kategoriaOszlop: adat.kategoriaOszlop,
  veletlenValogatas: adat.veletlenValogatas,
  mostErkezett: adat.mostErkezett,
}))
vi.mock("@modules/uj-kezdolap/carousel", () => ({
  default: ({ diak }: { diak: unknown[] }) => (
    <div data-testid="carousel-diak" data-darab={diak.length} />
  ),
}))
vi.mock("@modules/uj-kezdolap/blog", () => ({ default: () => null }))
vi.mock("@modules/uj-kezdolap/kategoria-oszlop", () => ({
  default: () => null,
}))
vi.mock("@modules/uj-kezdolap/mert-ezt-nezted", () => ({
  default: ({ valogatas }: { valogatas: unknown[] }) => (
    <div data-testid="x-mert" data-darab={valogatas.length} />
  ),
}))
vi.mock("@modules/uj-kezdolap/vasarlasi-cel", () => ({
  default: () => <div data-testid="x-cel" />,
}))
vi.mock("@modules/uj-kezdolap/most-erkezett", () => ({
  default: ({ termekek }: { termekek: unknown[] }) => (
    <div data-testid="x-erkezett" data-darab={termekek.length} />
  ),
}))
vi.mock("@modules/uj-kezdolap/youtube", () => ({
  default: () => <div data-testid="x-youtube" />,
}))
vi.mock("@modules/uj-kezdolap/friss-a-boltbol", () => ({
  default: ({ tartalom }: { tartalom: unknown }) => (
    <div data-testid="x-friss" data-tartalom={tartalom ? "van" : "nincs"} />
  ),
}))
vi.mock("@modules/uj-kezdolap/szolgaltatas-sav", () => ({
  default: () => null,
}))

vi.mock("../../(kezdolap)/page", () => ({
  generateMetadata: adat.regiMetaadat,
}))

import UjKezdolap, { generateMetadata } from "./page"

beforeEach(() => {
  adat.kategoriaOszlop.mockReset().mockResolvedValue([])
  adat.veletlenValogatas
    .mockReset()
    .mockResolvedValue([{ id: "p1" }, { id: "p2" }])
  adat.mostErkezett.mockReset().mockResolvedValue([{ termek: { id: "p9" } }])
  adat.kezdolapTartalom.mockReset()
})
afterEach(cleanup)

/**
 * AZ A V2 NYITOOLDAL A CAROUSELNEK CSAK AZ OS-BEN SZERKESZTETT DIAKAT ADJA (acrobot: mintaadat nem kerulhet a kirakatra). MI PIROSIT: ha a rekord nelkul (null) vagy `slides: null` mellett
 * valami diat kapna a carousel (a kezdoertek-diak a regi kezdolap sajatai); ha az OS diai nem jutnanak el hozza.
 */
const lap = async (tartalom: unknown) => {
  adat.kezdolapTartalom.mockResolvedValue(tartalom)
  render(await UjKezdolap({ params: Promise.resolve({ countryCode: "hu" }) }))
  return Number(screen.getByTestId("carousel-diak").getAttribute("data-darab"))
}

/**
 * WHAT TURNS IT RED: the arrivals row asking for its products only after the others answered (at the shop it would queue once more, and the
 * homepage was the slowest page after an emptying); its products not reaching the row.
 */
describe("the homepage's product data", () => {
  it("is asked for all at once, and the arrivals reach their row", async () => {
    adat.kezdolapTartalom.mockResolvedValue(null)
    let kesz = (_: unknown[]) => {}
    adat.veletlenValogatas.mockReturnValue(
      new Promise((resolve) => (kesz = resolve)),
    )
    const oldal = UjKezdolap({ params: Promise.resolve({ countryCode: "hu" }) })
    await vi.waitFor(() => expect(adat.mostErkezett).toHaveBeenCalledWith("hu"))
    kesz([])
    render(await oldal)
    expect(screen.getByTestId("x-erkezett").getAttribute("data-darab")).toBe(
      "1",
    )
  })
})

describe("az uj kezdolap carousel-adata", () => {
  it("no record, or slides not set: no slides at all (never the starting samples)", async () => {
    expect(await lap(null)).toBe(0)
    cleanup()
    expect(await lap({ texts: {}, slides: null })).toBe(0)
  })

  it("the slides the OS wrote reach the carousel, all of them", async () => {
    expect(
      await lap({
        texts: {},
        slides: [
          { title: "A" },
          { title: "B" },
          { title: "C" },
          { title: "D" },
        ],
      }),
    ).toBe(4)
  })
})

/**
 * A NYITOOLDAL EGYETLEN h1-E (K19, 2026-12-16): a kiszolgalt `/hu` 0 darab h1-et adott, mert a #1099 a regi kezdolapba tette, a `/hu` pedig ezt az uj lapot rendereli.
 * MI PIROSIT: ha az uj lapon nincs h1; ha kettő van; ha nem a bolt neve; ha nem rejtett (az oldal kinezete valtozna).
 */
describe("a nyitooldal h1-e", () => {
  it("exactly one h1: the shop's name, visually hidden", async () => {
    adat.kezdolapTartalom.mockResolvedValue(null)
    const { container } = render(
      await UjKezdolap({ params: Promise.resolve({ countryCode: "hu" }) }),
    )
    const cimek = container.querySelectorAll("h1")
    expect(cimek).toHaveLength(1)
    expect(cimek[0]!.textContent).toBe("Acropora")
    expect(cimek[0]!.className).toContain("sr-only")
  })
})

describe("a YouTube-sor helye", () => {
  it("is on the page, after the Tudástár block and before the Friss a boltból row", async () => {
    adat.kezdolapTartalom.mockResolvedValue(null)
    const { container } = render(
      await UjKezdolap({ params: Promise.resolve({ countryCode: "hu" }) }),
    )
    const yt = container.querySelector('[data-testid="x-youtube"]')
    const fb = container.querySelector('[data-testid="x-friss"]')
    expect(yt).not.toBeNull()
    expect(container.querySelector('[data-slot="youtube"]')).toBeNull()
    expect(
      yt!.compareDocumentPosition(fb!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

/**
 * A NYITOOLDAL METAADATA A REGI KEZDOLAPE (az atkapcsolas, acrobot 71576): a kanonikus cim a vegleges `/{orszag}` cim mindket allapotban, es az utvonalnak nincs sajat meta `robots` cimkeje.
 */
describe("az uj nyitooldal metaadata", () => {
  it("is the old homepage's own function", () => {
    expect(generateMetadata).toBe(adat.regiMetaadat)
  })
})

describe("a Vásárlási cél sor és a véletlen válogatás helye", () => {
  it("the goal row sits between the viewed row and the Tudástár block, and the viewed row gets the pool", async () => {
    adat.kezdolapTartalom.mockResolvedValue(null)
    const { container } = render(
      await UjKezdolap({ params: Promise.resolve({ countryCode: "hu" }) }),
    )
    const mert = container.querySelector('[data-testid="x-mert"]')
    const cel = container.querySelector('[data-testid="x-cel"]')
    const yt = container.querySelector('[data-testid="x-youtube"]')
    expect(mert?.getAttribute("data-darab")).toBe("2")
    expect(
      mert!.compareDocumentPosition(cel!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      cel!.compareDocumentPosition(yt!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

describe("a Friss a boltból sor helye", () => {
  it("is the last row, gets the homepage record, and the old slot is gone", async () => {
    adat.kezdolapTartalom.mockResolvedValue({ texts: {}, slides: null })
    const { container } = render(
      await UjKezdolap({ params: Promise.resolve({ countryCode: "hu" }) }),
    )
    const friss = container.querySelector('[data-testid="x-friss"]')
    expect(friss?.getAttribute("data-tartalom")).toBe("van")
    expect(container.querySelector('[data-slot="friss-a-boltbol"]')).toBeNull()
    expect(friss!.nextElementSibling).toBeNull()
  })
})
