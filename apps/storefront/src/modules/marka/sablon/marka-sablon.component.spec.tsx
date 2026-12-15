import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/marka/aquaforest",
}))

import type { Marka } from "@lib/data/brands"
import { translator } from "@lib/i18n/dictionary"

import MarkaSablon from "./marka-sablon"

afterEach(cleanup)

const t = translator("hu")
const marka = (over: Partial<Marka> = {}): Marka => ({
  name: "Aquaforest",
  handle: "aquaforest",
  description: null,
  intro: null,
  seo_title: null,
  meta_description: null,
  logo_url: null,
  website_url: null,
  updated_at: null,
  ...over,
})
const csempe = {
  id: "c1",
  nev: "Nyomelemek",
  href: "/categories/nyomelemek?marka=p",
  kep: "https://x.y/static/c.jpg",
  alkategoriak: [],
}
const rajzol = (m: Marka, csempek = [csempe]) =>
  render(
    <MarkaSablon marka={m} t={t} csempek={csempek}>
      <div data-testid="lista">a lista</div>
    </MarkaSablon>,
  )

/**
 * A MARKAOLDAL SABLON (card 15b5ad54). MI PIROSIT: ha egy kitoltetlen mezo ures dobozt rajzolna (tenyek nelkul sav, galeria nelkul kep, csempe nelkul szakasz); ha a gyenge szin a stilusba jutna; ha a gomb nem a #termekek-re ugrana;
 * ha a lista nem a "Termekek" szakaszban allna; ha ket h1 lenne; ha a marka szine a gombot szinezne (a gomb narancs marad); ha a tenyek 4 fole mennenek; ha a kep nelkuli hero nem egyszinu.
 */
describe("MarkaSablon", () => {
  it("the minimal brand (only a colour): a plain hero, the button, the list and the ask strip; no facts, no pictures, no tiles", () => {
    rajzol(marka({ accent_color: "#6b2f8f" }), [])
    expect(screen.getByTestId("marka-hero")).toBeTruthy()
    expect(screen.queryByTestId("marka-hero-kep")).toBeNull()
    expect(screen.queryByTestId("marka-tagline")).toBeNull()
    expect(screen.queryByTestId("marka-tenyek")).toBeNull()
    expect(screen.queryByTestId("marka-bemutato")).toBeNull()
    expect(screen.queryByTestId("marka-galeria")).toBeNull()
    expect(screen.queryByTestId("marka-csempek")).toBeNull()
    expect(
      within(screen.getByTestId("marka-termekek")).getByTestId("lista"),
    ).toBeTruthy()
    expect(screen.getByTestId("marka-kerdezz")).toBeTruthy()
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1)
  })

  it("the full brand: hero picture and tagline, four facts at most, the about text in paragraphs, the gallery with alt texts, the tiles", () => {
    rajzol(
      marka({
        accent_color: "#6b2f8f",
        hero_image_url: "https://x.y/static/h.jpg",
        hero_image_mobile_url: "https://x.y/static/m.jpg",
        tagline: "Egy mondat a márkáról.",
        facts: [1, 2, 3, 4, 5].map((n) => ({
          value: String(n),
          label: `címke ${n}`,
        })),
        intro: "Első bekezdés.\n\nMásodik bekezdés.",
        gallery: [
          { url: "https://x.y/static/1.jpg", alt: "Labor" },
          { url: "https://x.y/static/2.jpg", alt: "Csomag" },
        ],
      }),
    )
    expect(screen.getByTestId("marka-hero-kep").getAttribute("src")).toBe(
      "https://x.y/static/h.jpg",
    )
    expect(
      screen
        .getByTestId("marka-hero")
        .querySelector("source")!
        .getAttribute("srcset"),
    ).toBe("https://x.y/static/m.jpg")
    expect(screen.getByTestId("marka-tagline").textContent).toBe(
      "Egy mondat a márkáról.",
    )
    expect(
      within(screen.getByTestId("marka-tenyek")).getAllByText(/címke/),
    ).toHaveLength(4)
    const bemutato = screen.getByTestId("marka-bemutato")
    expect(within(bemutato).getByText("Első bekezdés.")).toBeTruthy()
    expect(within(bemutato).getByText("Második bekezdés.")).toBeTruthy()
    expect(
      Array.from(
        screen.getByTestId("marka-galeria").querySelectorAll("img"),
      ).map((i) => i.getAttribute("alt")),
    ).toEqual(["Labor", "Csomag"])
    expect(
      within(screen.getByTestId("marka-csempek")).getByText("Nyomelemek"),
    ).toBeTruthy()
  })

  it("the colour goes into the style only when it carries white text; a weak one is dropped", () => {
    rajzol(marka({ accent_color: "#6b2f8f" }))
    expect(screen.getByTestId("marka-sablon").getAttribute("style")).toContain(
      "--brand: #6b2f8f",
    )
    cleanup()
    rajzol(marka({ accent_color: "#ff9500", tagline: "x" }))
    expect(
      screen.getByTestId("marka-sablon").getAttribute("style") ?? "",
    ).not.toContain("--brand")
    cleanup()
    rajzol(marka({ accent_color: "#6b2f8f; background:url(x)", tagline: "x" }))
    expect(
      screen.getByTestId("marka-sablon").getAttribute("style") ?? "",
    ).not.toContain("url(")
  })

  it("the button jumps to the product section and stays the shop's orange button (no brand colour on it)", () => {
    rajzol(marka({ accent_color: "#6b2f8f" }))
    const cta = screen.getByRole("link", { name: "Nézd meg a termékeket" })
    expect(cta.getAttribute("href")).toBe("#termekek")
    expect(cta.className).toContain("bg-tk-accent")
    expect(cta.getAttribute("style") ?? "").toBe("")
    expect(screen.getByTestId("marka-termekek").id).toBe("termekek")
  })

  it("the logo chip shows the logo with the name as alt, or the name itself", () => {
    rajzol(marka({ logo_url: "https://x.y/static/logo.png", tagline: "x" }))
    expect(screen.getByAltText("Aquaforest")).toBeTruthy()
    cleanup()
    rajzol(marka({ tagline: "x" }))
    expect(screen.getByTestId("marka-logo").textContent).toBe("Aquaforest")
  })
})
