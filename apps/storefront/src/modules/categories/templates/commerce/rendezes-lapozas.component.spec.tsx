import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/*
  A RENDEZES ES A "TOVABBI TERMEKEK" (task commerce-kategoria-rendezes-lapozas; murena QA-lelete, merve a teszt kirakaton 2026-12-10,
  acrobot 70115 dontese). MI PIROSIT: ha a rendezes nem teljes navigacioval megy (a kliensoldali navigacio a `_szurt` atirast nem
  tolti be), vagy a lapszamot / a halmozast viszi; ha a gomb JS-sel nem a halmozott listara visz, vagy modosito billentyuvel is
  elkapja a kattintast; ha a halmozott lista nem az 1. laptol kerdez, nem N lapnyit, a szamlalo nem az elejetol szamol, a kartyak
  horgonya nem a teljes listabeli hely; ha a felso hataron is halmozna.
*/

const nav = vi.hoisted(() => ({ countryCode: "hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: nav.countryCode }),
  usePathname: () => "/hu/categories/termekek",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
const navigacio = vi.hoisted(() => ({ teljesNavigacio: vi.fn() }))
vi.mock("@lib/util/teljes-navigacio", () => navigacio)
const adat = vi.hoisted(() => ({
  listProducts: vi.fn(),
  listProductsWithSort: vi.fn(),
  katalogusKorLista: vi.fn(),
}))
vi.mock("@lib/data/products", () => adat)
const katAdat = vi.hoisted(() => ({ listCategories: vi.fn() }))
vi.mock("@lib/data/categories", () => katAdat)
const tartasAdat = vi.hoisted(() => ({ tartasiSzuroValasz: vi.fn() }))
vi.mock("@lib/data/tartasi-szuro", () => tartasAdat)
vi.mock("@lib/data/cart", () => ({ addToCart: vi.fn() }))

import { HALMOZOTT_MAX, halmozottLapszam } from "@lib/util/halmozott-lap"
import CommerceKategoriaLap, { LAP_MERET } from "./kategoria-lap"
import CommerceRendezes from "./rendezes"
import TovabbiGomb from "./tovabbi-gomb"

const KATEGORIA = {
  id: "pcat_termekek",
  name: "Termékek",
  handle: "termekek",
  category_children: [],
} as never

const termekek = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `prod_${i}`,
    title: `Termek ${i}`,
    handle: `termek-${i}`,
    variants: [],
  }))

const lap = async (props: Record<string, unknown> = {}) =>
  render(
    await CommerceKategoriaLap({
      category: KATEGORIA,
      page: 1,
      countryCode: "hu",
      ...props,
    }),
  )

beforeEach(() => {
  katAdat.listCategories.mockResolvedValue([])
  adat.listProducts.mockResolvedValue({
    response: { products: [], count: 0 },
    nextPage: null,
  })
  adat.listProductsWithSort.mockResolvedValue({
    response: { products: termekek(LAP_MERET), count: 40 },
    nextPage: 2,
  })
  adat.katalogusKorLista.mockResolvedValue({ products: [], count: 0 })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  window.history.replaceState(null, "", "/")
})

describe("a rendezes", () => {
  it("teljes navigacioval megy, az uj rendezessel, a lapszam es a halmozas nelkul, a tobbi parameter marad", () => {
    window.history.replaceState(
      null,
      "",
      "/hu/categories/termekek?marka=pcol_ati&page=3&lapig=2",
    )
    render(<CommerceRendezes sortBy="created_at" />)
    fireEvent.change(screen.getByTestId("commerce-rendezes"), {
      target: { value: "price_asc" },
    })
    expect(navigacio.teljesNavigacio).toHaveBeenCalledWith(
      "/hu/categories/termekek?marka=pcol_ati&sortBy=price_asc",
    )
  })
})

describe("a Tovabbi termekek gombja", () => {
  const gomb = (halmozoHref: string | null) =>
    render(
      <TovabbiGomb href="?page=2" halmozoHref={halmozoHref}>
        Tovább
      </TovabbiGomb>,
    )

  it("JS-sel a halmozott listara visz; a link maga a kovetkezo lap marad", () => {
    gomb("?lapig=2#kartya-19")
    const link = screen.getByTestId("category-more-products")
    expect(link.getAttribute("href")).toBe("?page=2")
    expect(fireEvent.click(link)).toBe(false)
    expect(navigacio.teljesNavigacio).toHaveBeenCalledWith("?lapig=2#kartya-19")
  })

  it("modosito billentyuvel, vagy ha a lista nem halmozhato, a bongeszo dont (a link kovetkezik)", () => {
    gomb("?lapig=2#kartya-19")
    const link = screen.getByTestId("category-more-products")
    expect(fireEvent.click(link, { ctrlKey: true })).toBe(true)
    expect(fireEvent.click(link, { metaKey: true })).toBe(true)
    cleanup()
    gomb(null)
    expect(fireEvent.click(screen.getByTestId("category-more-products"))).toBe(
      true,
    )
    expect(navigacio.teljesNavigacio).not.toHaveBeenCalled()
  })
})

describe("a halmozott lista a kategorialapon", () => {
  it("az 1. laptol N lapnyit kerdez, az elejetol szamol, a horgony a teljes listabeli hely, es a gomb a kovetkezo halmozasra visz", async () => {
    // a page parameter is ignored on the accumulated list: it starts from the first product
    await lap({ lapig: 2, page: 5 })
    const hivas = adat.listProductsWithSort.mock.calls[0]![0]
    expect(hivas.page).toBe(1)
    expect(hivas.queryParams.limit).toBe(2 * LAP_MERET)
    const szamlalo =
      screen.getByTestId("kategoria-hol-tartunk").textContent ?? ""
    expect(szamlalo).toContain(`${2 * LAP_MERET}`)
    expect(szamlalo).not.toContain("–")
    const sorok = within(
      screen.getByTestId("category-products-list"),
    ).getAllByRole("listitem")
    expect(sorok[0]!.id).toBe("kartya-1")
    const tovabb = screen.getByTestId("category-more-products")
    expect(tovabb.getAttribute("href")).toBe("?page=3")
    fireEvent.click(tovabb)
    expect(navigacio.teljesNavigacio).toHaveBeenCalledWith(
      `?lapig=3#kartya-${2 * LAP_MERET + 1}`,
    )
  })

  it("a sima 2. lap a 19. termektol szamol es horgonyoz, a gomb innen is halmoz", async () => {
    await lap({ page: 2 })
    expect(adat.listProductsWithSort.mock.calls[0]![0].page).toBe(2)
    expect(screen.getByTestId("kategoria-hol-tartunk").textContent).toContain(
      `${LAP_MERET + 1}–${2 * LAP_MERET}`,
    )
    const sorok = within(
      screen.getByTestId("category-products-list"),
    ).getAllByRole("listitem")
    expect(sorok[0]!.id).toBe(`kartya-${LAP_MERET + 1}`)
    fireEvent.click(screen.getByTestId("category-more-products"))
    expect(navigacio.teljesNavigacio).toHaveBeenCalledWith(
      `?lapig=3#kartya-${2 * LAP_MERET + 1}`,
    )
  })

  it("a felso hataron nem halmoz tovabb: a gomb a sima kovetkezo lap", async () => {
    adat.listProductsWithSort.mockResolvedValue({
      response: { products: termekek(LAP_MERET), count: 1000 },
      nextPage: null,
    })
    await lap({ lapig: HALMOZOTT_MAX })
    const tovabb = screen.getByTestId("category-more-products")
    expect(tovabb.getAttribute("href")).toBe(`?page=${HALMOZOTT_MAX + 1}`)
    expect(fireEvent.click(tovabb)).toBe(true)
    expect(navigacio.teljesNavigacio).not.toHaveBeenCalled()
  })
})

describe("halmozottLapszam", () => {
  it("2 es a felso hatar kozotti egesz, kulonben null", () => {
    expect(
      [
        undefined,
        "",
        "1",
        "2",
        "7",
        String(HALMOZOTT_MAX),
        String(HALMOZOTT_MAX + 1),
        "2.5",
        "-3",
        "x",
      ].map(halmozottLapszam),
    ).toEqual([null, null, null, 2, 7, HALMOZOTT_MAX, null, null, null, null])
  })
})
