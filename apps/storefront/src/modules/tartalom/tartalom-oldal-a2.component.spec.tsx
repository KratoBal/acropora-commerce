import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { TartalomOldal } from "@lib/data/tartalom"

import { TartalomOldalSablon } from "./tartalom-oldal"

vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))

afterEach(cleanup)

const oldal = (over: Partial<TartalomOldal> = {}): TartalomOldal =>
  ({
    kind: "ARTICLE",
    handle: "feny",
    title: "Fény és korallok kapcsolata",
    summary: null,
    cover_image_url: "https://x.test/boritokep.jpg",
    cover_image_alt: "Korall",
    published_at: "2024-05-31T22:30:00.000Z",
    updated_at: null,
    body_html:
      "<p><strong>Nektek is feltűnt?</strong></p><p><strong>A medencéd fényviszonyai állandók.</strong></p>" +
      "<p>Szöveg.</p><p><strong>Miért szükséges az állandóság?</strong></p><p>Folytatás <strong>kiemeléssel</strong>.</p>",
    ...over,
  }) as TartalomOldal

/**
 * A TUDASTAR CIKKOLDAL AZ A V2 NEZETBEN (a kapcsolo mogott; kartya 3aa9234c, Balazs 12-14: "igy eleg hulyen nez ki"). MI PIROSIT: ha a kapcsolo nelkul a regi oldal (keskeny 760 px, fehér doboz) valtozik; ha az A v2-ben marad a doboz vagy a
 * keskeny oszlop; ha a nyitokep nem fekvo (16:9) vagy nem oszlop-szeles; ha a vezeto bekezdes felkover marad; ha a kerdes-szeru felkover bekezdes nem kozcim; ha a hasznos szoveg elveszik.
 */
describe("a Tudástár cikkoldal az A v2 nézetben", () => {
  it("without `a2` the old page: the narrow 760 px column and the white box", () => {
    render(<TartalomOldalSablon oldal={oldal()} />)
    expect(screen.getByTestId("tartalom-oldal").className).toContain(
      "max-w-[760px]",
    )
    expect(screen.getByTestId("tartalom-torzs").className).toContain(
      "bg-acr-white",
    )
    expect(screen.getByTestId("tartalom-torzs").innerHTML).not.toContain(
      "tartalom-bevezeto",
    )
  })

  it("with `a2` one wide reading column, no box, a landscape cover as wide as the column", () => {
    render(<TartalomOldalSablon oldal={oldal()} a2 />)
    const cikk = screen.getByTestId("tartalom-oldal")
    expect(cikk.className).toContain("max-w-[944px]")
    expect(cikk.className).not.toContain("max-w-[760px]")
    const torzs = screen.getByTestId("tartalom-torzs")
    expect(torzs.className).not.toContain("bg-acr-white")
    const kep = screen.getByTestId("tartalom-boritokep")
    expect(kep.className).toContain("aspect-video")
    expect(kep.className).toContain("w-full")
    expect(kep.className).toContain("object-cover")
  })

  it("with `a2` the lead is not bold, the question-like bold paragraph is a heading, the rest is intact", () => {
    render(<TartalomOldalSablon oldal={oldal()} a2 />)
    const torzs = screen.getByTestId("tartalom-torzs")
    const vezetok = torzs.querySelectorAll("p.tartalom-bevezeto")
    expect(vezetok).toHaveLength(2)
    expect(vezetok[0]!.querySelector("strong")).toBeNull()
    expect(torzs.querySelector("h2")?.textContent).toBe(
      "Miért szükséges az állandóság?",
    )
    expect(torzs.textContent).toContain("Folytatás kiemeléssel.")
    expect(torzs.querySelector("p strong")?.textContent).toBe("kiemeléssel")
  })

  it("with `a2` the text column is the reading width (68ch) under the wider title and cover; a 'back' link at the top AND the end; the cover's alt falls back to the title", () => {
    render(<TartalomOldalSablon oldal={oldal({ cover_image_alt: null })} a2 />)
    expect(screen.getByTestId("tartalom-torzs").className).toContain(
      "max-w-[68ch]",
    )
    expect(screen.getByTestId("tartalom-vissza")).toBeInTheDocument()
    expect(screen.getByTestId("tartalom-vissza-lent")).toBeInTheDocument()
    expect(screen.getByTestId("tartalom-boritokep").getAttribute("alt")).toBe(
      "Fény és korallok kapcsolata",
    )
  })

  // the cover is the article's largest element (nautilus 2026-12-28): asked for first, never lazily, in both looks
  it.each([true, false])("the cover is asked for first (a2: %s)", (a2) => {
    render(<TartalomOldalSablon oldal={oldal()} a2={a2} />)
    const kep = screen.getByTestId("tartalom-boritokep")
    expect(kep.getAttribute("fetchpriority")).toBe("high")
    expect(kep.getAttribute("loading")).not.toBe("lazy")
  })

  it("with `a2` a page without a cover and a body renders just the title", () => {
    render(
      <TartalomOldalSablon
        oldal={oldal({ cover_image_url: null, body_html: "" })}
        a2
      />,
    )
    expect(screen.queryByTestId("tartalom-boritokep")).toBeNull()
    expect(screen.queryByTestId("tartalom-torzs")).toBeNull()
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Fény és korallok kapcsolata",
    )
  })
})
