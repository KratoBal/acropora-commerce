import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { translator } from "@lib/i18n/dictionary"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

import KategoriaCsempek, {
  CSEMPE_KEP_SIZES,
  RALEPES_KESLELTETES_MS,
} from "./kategoria-csempek"

afterEach(cleanup)

const csempe = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  nev: `Nev ${id}`,
  href: `/categories/${id}`,
  kep: `https://x.test/${id}.jpg`,
  alkategoriak: [],
  ...extra,
})

/**
 * A CSEMPE-RACS (acrobot 72432). MI PIROSIT: ha a csempe nem a kategoria-oldalra vinne (orszagkoddal); ha a kep nelkuli csempe kepet rajzolna; ha a racs nem 2 / 4 oszlopos; ha a
 * ralepett lista telefonon is latszana (a telefonon a csempe sima link); ha az alkategoria-lista linkjei nem a kategoriakra vinnenek; ha a nev nem a h3 szerep.
 */
describe("KategoriaCsempek", () => {
  const t = translator("hu")

  it("nothing for no tiles", () => {
    const { container } = render(
      <KategoriaCsempek csempek={[]} cim={t("category.subcategories")} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it("each tile: the category link, the photo (empty alt), the name in the h3 role; no photo, no image", () => {
    render(
      <KategoriaCsempek
        csempek={[csempe("a"), csempe("b", { kep: null })]}
        cim={t("category.subcategories")}
      />,
    )
    const csempek = screen.getAllByTestId("kategoria-csempe")
    const a = within(csempek[0]!).getAllByRole("link")[0]!
    expect(a.getAttribute("href")).toBe("/hu/categories/a")
    expect(
      within(csempek[0]!)
        .getByTestId("kategoria-csempe-kep")
        .getAttribute("alt"),
    ).toBe("")
    expect(within(csempek[0]!).getByText("Nev a").className).toContain(
      "text-h3",
    )
    expect(within(csempek[1]!).queryByTestId("kategoria-csempe-kep")).toBeNull()
    // a kep nelkuli csempe a kep-ikont kapja (aria-hidden), a keppel rendelkezo nem
    const ikon = within(csempek[1]!).getByTestId("kategoria-csempe-nincs-kep")
    expect(ikon.getAttribute("aria-hidden")).toBe("true")
    expect(ikon.querySelector("svg")).not.toBeNull()
    expect(
      within(csempek[0]!).queryByTestId("kategoria-csempe-nincs-kep"),
    ).toBeNull()
    expect(within(csempek[1]!).getByText("Nev b")).toBeTruthy()
  })

  it("two columns on a phone, four on a desktop", () => {
    render(
      <KategoriaCsempek
        csempek={[csempe("a")]}
        cim={t("category.subcategories")}
      />,
    )
    const racs = screen.getByTestId("kategoria-csempek")
    expect(racs.className).toContain("grid-cols-2")
    expect(racs.className).toContain("lg:grid-cols-4")
  })

  describe("the subcategory list on a hovering desktop", () => {
    const tizenegy = csempe("a", {
      alkategoriak: [{ id: "a1", nev: "Aljzat", href: "/categories/a1" }],
    })
    const csempeElem = () => screen.getAllByTestId("kategoria-csempe")[0]!
    const lista = () => screen.getByTestId("kategoria-csempe-alkategoriak")
    const asztali = (matches: boolean) =>
      vi.stubGlobal(
        "matchMedia",
        vi.fn().mockReturnValue({
          matches,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }),
      )
    afterEach(() => {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    })

    it("closed at first; it opens only after the hover intent (150 ms), not at once", () => {
      vi.useFakeTimers()
      asztali(true)
      render(
        <KategoriaCsempek
          csempek={[tizenegy, csempe("b")]}
          cim={t("category.subcategories")}
        />,
      )
      expect(lista().hasAttribute("hidden")).toBe(true)
      fireEvent.mouseEnter(csempeElem())
      act(() => vi.advanceTimersByTime(RALEPES_KESLELTETES_MS - 10))
      expect(lista().hasAttribute("hidden")).toBe(true)
      act(() => vi.advanceTimersByTime(20))
      expect(lista().hasAttribute("hidden")).toBe(false)
      // a tile with no subcategories gets no empty list
      expect(
        screen.getAllByTestId("kategoria-csempe-alkategoriak"),
      ).toHaveLength(1)
    })

    it("leaving before the intent cancels it, leaving after it closes the list", () => {
      vi.useFakeTimers()
      asztali(true)
      render(
        <KategoriaCsempek
          csempek={[tizenegy]}
          cim={t("category.subcategories")}
        />,
      )
      fireEvent.mouseEnter(csempeElem())
      act(() => vi.advanceTimersByTime(100))
      fireEvent.mouseLeave(csempeElem())
      act(() => vi.advanceTimersByTime(500))
      expect(lista().hasAttribute("hidden")).toBe(true)
      fireEvent.mouseEnter(csempeElem())
      act(() => vi.advanceTimersByTime(200))
      expect(lista().hasAttribute("hidden")).toBe(false)
      fireEvent.mouseLeave(csempeElem())
      expect(lista().hasAttribute("hidden")).toBe(true)
    })

    it("Escape closes it with the mouse still over the tile and the focus elsewhere (WCAG 1.4.13)", () => {
      vi.useFakeTimers()
      asztali(true)
      render(
        <KategoriaCsempek
          csempek={[tizenegy]}
          cim={t("category.subcategories")}
        />,
      )
      fireEvent.mouseEnter(csempeElem())
      act(() => vi.advanceTimersByTime(200))
      expect(lista().hasAttribute("hidden")).toBe(false)
      // az egeret nem mozditjuk, a fokusz a dokumentumon van, nem a csempen
      fireEvent.keyDown(document.body, { key: "Escape" })
      expect(lista().hasAttribute("hidden")).toBe(true)
    })

    it("never opens without a hovering desktop (a phone, a touch tablet)", () => {
      vi.useFakeTimers()
      asztali(false)
      render(
        <KategoriaCsempek
          csempek={[tizenegy]}
          cim={t("category.subcategories")}
        />,
      )
      fireEvent.mouseEnter(csempeElem())
      act(() => vi.advanceTimersByTime(1000))
      expect(lista().hasAttribute("hidden")).toBe(true)
      // and below the desktop width the CSS keeps it out whatever the state
      expect(lista().className).toContain("max-lg:hidden")
    })

    it("the list is a solid sheet over the neighbours: its own background, border, shadow, above the grid; its links lead to the subcategories, 44 px", () => {
      asztali(true)
      render(
        <KategoriaCsempek
          csempek={[tizenegy]}
          cim={t("category.subcategories")}
        />,
      )
      const k = lista().className
      for (const osztaly of [
        "bg-tk-surface",
        "border",
        "border-tk-line",
        "z-30",
        "absolute",
      ]) {
        expect(k.split(" ")).toContain(osztaly)
      }
      expect(k).toContain("shadow-[var(--sh-hover)]")
      const link = within(lista()).getByText("Aljzat").closest("a")!
      expect(link.getAttribute("href")).toBe("/hu/categories/a1")
      expect(link.className).toContain("min-h-[var(--touch)]")
    })
  })
})

/**
 * A CSEMPE KEPE AZ OPTIMALIZALON AT (T11, commerce-audit-2026-12-16: a `/hu/kategoriak` egy 279 KB-os JPG-t toltott egy csempebe). MI PIROSIT: ha a Medusa
 * `/static/` kepe nyersen menne, `srcset` es a racs szerinti `sizes` nelkul; ha mas hosztu kep az optimalizalora kerulne; ha a csempe kepe nem lusta.
 */
describe("KategoriaCsempek images", () => {
  const HATTER = "https://commerce-stage.acropora.hu"
  afterEach(() => vi.unstubAllEnvs())

  it("the shop's own photo: optimiser address, srcset, the grid's sizes, lazy", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", HATTER)
    render(
      <KategoriaCsempek
        csempek={[csempe("a", { kep: `${HATTER}/static/a.jpg` })]}
        cim="x"
      />,
    )
    const kep = screen.getByTestId("kategoria-csempe-kep")
    expect(kep.getAttribute("src")).toMatch(/^\/_next\/image\?url=/)
    expect(kep.getAttribute("srcset")).toBeTruthy()
    expect(kep.getAttribute("sizes")).toBe(CSEMPE_KEP_SIZES)
    expect(kep.getAttribute("loading")).toBe("lazy")
  })

  it("another host's photo stays as it is", () => {
    vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", HATTER)
    render(<KategoriaCsempek csempek={[csempe("a")]} cim="x" />)
    const kep = screen.getByTestId("kategoria-csempe-kep")
    expect(kep.getAttribute("src")).toBe("https://x.test/a.jpg")
    expect(kep.getAttribute("srcset")).toBeNull()
  })
})
