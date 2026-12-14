import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { translator } from "@lib/i18n/dictionary"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

import KategoriaCsempek from "./kategoria-csempek"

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
    const { container } = render(<KategoriaCsempek csempek={[]} t={t} />)
    expect(container.firstChild).toBeNull()
  })

  it("each tile: the category link, the photo (empty alt), the name in the h3 role; no photo, no image", () => {
    render(
      <KategoriaCsempek
        csempek={[csempe("a"), csempe("b", { kep: null })]}
        t={t}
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
    expect(within(csempek[1]!).getByText("Nev b")).toBeTruthy()
  })

  it("two columns on a phone, four on a desktop", () => {
    render(<KategoriaCsempek csempek={[csempe("a")]} t={t} />)
    const racs = screen.getByTestId("kategoria-csempek")
    expect(racs.className).toContain("grid-cols-2")
    expect(racs.className).toContain("lg:grid-cols-4")
  })

  it("the hover list only on a hovering desktop (hidden otherwise), its links lead to the subcategories", () => {
    render(
      <KategoriaCsempek
        csempek={[
          csempe("a", {
            alkategoriak: [{ id: "a1", nev: "Aljzat", href: "/categories/a1" }],
          }),
          csempe("b"),
        ]}
        t={t}
      />,
    )
    const lista = screen.getByTestId("kategoria-csempe-alkategoriak")
    expect(lista.className.split(" ")).toContain("hidden")
    // MINDKET nyito allapot (ralepes, fokusz) csak a hover-kepes, asztali media-n belul: egyik sem all meg a sima alakban
    for (const allapot of ["group-hover:block", "group-focus-within:block"]) {
      const tokenek = lista.className
        .split(" ")
        .filter((k) => k.endsWith(allapot))
      expect(tokenek).toHaveLength(1)
      expect(tokenek[0]).toContain("(hover:hover)_and_(min-width:1024px)")
    }
    expect(
      within(lista).getByText("Aljzat").closest("a")!.getAttribute("href"),
    ).toBe("/hu/categories/a1")
    // a csempe, aminek nincs alkategoriaja, nem kap ures listat
    expect(screen.getAllByTestId("kategoria-csempe-alkategoriak")).toHaveLength(
      1,
    )
  })
})
