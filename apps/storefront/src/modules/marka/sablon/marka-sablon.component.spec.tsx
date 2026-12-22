import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/marka/aquaforest",
}))

import type { Marka } from "@lib/data/brands"
import { translator } from "@lib/i18n/dictionary"

import MarkaSablon from "./marka-sablon"

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", "https://x.y"))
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
  handle: "nyomelemek",
  href: "/marka/aquaforest?kategoria=nyomelemek#termekek",
  teljesBetoltes: true,
  kep: "https://x.y/static/c.jpg",
  alkategoriak: [],
}
const rajzol = (
  m: Marka,
  csempek = [csempe],
  aktivKategoria: string | null = null,
  termekDb: number | null = null,
) =>
  render(
    <MarkaSablon
      marka={m}
      t={t}
      csempek={csempek}
      termekDb={termekDb}
      aktivKategoria={aktivKategoria}
    >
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

  it("the logo chip is the logo PICTURE with the name as alt; without a (usable) logo there is no chip, the h1 says the name once", () => {
    rajzol(marka({ logo_url: "https://x.y/static/logo.png", tagline: "x" }))
    expect(screen.getByAltText("Aquaforest")).toBeTruthy()
    cleanup()
    for (const logo of [
      null,
      "https://evil.example/static/logo.png",
      "https://x.y/static/a.png 1x, https://evil.example/p.gif 2x",
    ]) {
      rajzol(marka({ logo_url: logo, tagline: "x" }))
      expect(screen.queryByTestId("marka-logo")).toBeNull()
      expect(screen.getAllByText("Aquaforest")).toHaveLength(2) // the breadcrumb and the h1
      cleanup()
    }
  })

  /*
    A VILAGOS LOGO CHIPJE (kartya d42025e2, acrobot 77558): a fehér logo (Ecotech) a fehér chipen láthatatlan lenne. A `#logo-vilagos` jelző mellett a chip hátterét a MÁRKA
    SZÍNE adja (a logó változatlanul rajta), a jelző nélkül a chip fehér marad. MI PIROSIT: ha a jelzős logó fehér chipen áll; ha a jelző az `<img src>`-be kerül; ha a
    chip hátterét a márkaszín helyett semmi nem adná (nincs színe a márkának: a tartalék sötét); ha a jelző nélküli logó chipje megváltozna.
  */
  it("a light logo (#logo-vilagos) sits on a chip in the brand's colour, the flag stays out of the picture's address; every other logo keeps the white chip", () => {
    rajzol(
      marka({
        logo_url: "https://x.y/static/logo.png#logo-vilagos",
        accent_color: "#2d3742",
        tagline: "x",
      }),
    )
    const chip = screen.getByTestId("marka-logo")
    expect(chip.getAttribute("data-vilagos-logo")).toBe("true")
    expect(chip.className).toContain("bg-[color:var(--brand,#2d3742)]")
    expect(chip.className).not.toContain("bg-white")
    expect(screen.getByAltText("Aquaforest").getAttribute("src")).toBe(
      "https://x.y/static/logo.png",
    )
    cleanup()
    for (const logo of [
      "https://x.y/static/logo.png",
      "https://x.y/static/logo.png#masik",
    ]) {
      rajzol(marka({ logo_url: logo, accent_color: "#2d3742", tagline: "x" }))
      const normal = screen.getByTestId("marka-logo")
      expect(normal.className).toContain("bg-white")
      expect(normal.hasAttribute("data-vilagos-logo")).toBe(false)
      expect(screen.getByAltText("Aquaforest").getAttribute("src")).toBe(
        "https://x.y/static/logo.png",
      )
      cleanup()
    }
    // a jelzo egy idegen cimen nem nyit kaput
    rajzol(
      marka({
        logo_url: "https://evil.example/static/logo.png#logo-vilagos",
        tagline: "x",
      }),
    )
    expect(screen.queryByTestId("marka-logo")).toBeNull()
  })

  it("the hero focus (#fokusz-NN on the desktop picture) sets where the crop sits; the address in the markup carries no flag", () => {
    rajzol(
      marka({
        hero_image_url: "https://x.y/static/h.jpg#fokusz-70",
        hero_image_mobile_url: "https://x.y/static/m.jpg",
      }),
    )
    const kep = screen.getByTestId("marka-hero-kep") as HTMLImageElement
    expect(kep.getAttribute("src")).toBe("https://x.y/static/h.jpg")
    // a fokusz a keret kepe-sajat valtozoja, es a telefonos kep melle CSAK a 820 px feletti nezetben hat (a <source> 819 px alatt a telefonos kepet adja, annak a vagasa a sajatja; barracuda, #1202)
    expect(kep.style.getPropertyValue("--hero-fokusz")).toBe("70% 50%")
    expect(kep.className).toContain(
      "min-[820px]:[object-position:var(--hero-fokusz)]",
    )
    expect(kep.className).not.toMatch(/(^|\s)\[object-position/)
    expect(document.body.innerHTML).not.toContain("#fokusz")
  })

  it("without a phone picture the desktop picture is on the phone too: the focus holds at every width", () => {
    rajzol(marka({ hero_image_url: "https://x.y/static/h.jpg#fokusz-70" }))
    const kep = screen.getByTestId("marka-hero-kep") as HTMLImageElement
    expect(kep.style.getPropertyValue("--hero-fokusz")).toBe("70% 50%")
    expect(kep.className).toMatch(
      /(^|\s)\[object-position:var\(--hero-fokusz\)\]/,
    )
    expect(kep.className).not.toContain("min-[820px]")
  })

  it.each([
    ["no flag", "https://x.y/static/h.jpg"],
    ["the default (50)", "https://x.y/static/h.jpg#fokusz-50"],
    ["an out-of-range flag", "https://x.y/static/h.jpg#fokusz-101"],
    ["a typo flag", "https://x.y/static/h.jpg#fokus-70"],
    ["another flag", "https://x.y/static/h.jpg#logo-vilagos"],
  ])("%s: the crop stays in the middle (no inline position)", (_nev, cim) => {
    rajzol(marka({ hero_image_url: cim }))
    const kep = screen.getByTestId("marka-hero-kep") as HTMLImageElement
    expect(kep.style.getPropertyValue("--hero-fokusz")).toBe("")
    expect(kep.className).not.toContain("object-position")
    expect(kep.getAttribute("src")).toBe("https://x.y/static/h.jpg")
  })

  it("a phone picture alone takes no focus (only the desktop address carries one)", () => {
    rajzol(
      marka({ hero_image_mobile_url: "https://x.y/static/m.jpg#fokusz-70" }),
    )
    const kep = screen.getByTestId("marka-hero-kep") as HTMLImageElement
    // a phone picture takes no focus: neither the variable nor a position class (barracuda, #1202: the old check looked at an inline style the code no longer sets)
    expect(kep.style.getPropertyValue("--hero-fokusz")).toBe("")
    expect(kep.className).not.toContain("object-position")
    // and the address in the markup carries no flag either
    expect(kep.getAttribute("src")).toBe("https://x.y/static/m.jpg")
  })

  it("a picture that is not one of the shop's own is not drawn, and a srcset-shaped value never reaches the markup (barracuda on #1084)", () => {
    rajzol(
      marka({
        hero_image_url: "https://x.y/static/h.jpg",
        hero_image_mobile_url:
          "https://x.y/static/m.jpg 1x, https://evil.example/p.gif 2x",
        gallery: [
          { url: "https://evil.example/static/g.jpg", alt: "idegen" },
          { url: "https://x.y/static/g2.jpg", alt: "saját" },
        ],
      }),
    )
    const html = document.body.innerHTML
    expect(html).not.toContain("evil.example")
    expect(screen.getByTestId("marka-hero").querySelector("source")).toBeNull()
    expect(screen.getByTestId("marka-hero-kep").getAttribute("src")).toBe(
      "https://x.y/static/h.jpg",
    )
    expect(
      Array.from(
        screen.getByTestId("marka-galeria").querySelectorAll("img"),
      ).map((i) => i.getAttribute("alt")),
    ).toEqual(["saját"])
  })

  it("the product-count fact shows the LIVE count, not the typed one; the other facts are untouched (K22)", () => {
    const tenyek = [
      { value: "Lengyelország", label: "származás" },
      { value: "80 termék", label: "nálunk kapható" },
    ]
    rajzol(marka({ facts: tenyek }), [], null, 77)
    const sav = screen.getByTestId("marka-tenyek")
    expect(within(sav).getByText("77 termék")).toBeTruthy()
    expect(within(sav).queryByText("80 termék")).toBeNull()
    expect(within(sav).getByText("Lengyelország")).toBeTruthy()
  })

  it("without a live count (the request failed) the typed count stays (K22)", () => {
    rajzol(
      marka({ facts: [{ value: "80 termék", label: "nálunk kapható" }] }),
      [],
      null,
      null,
    )
    expect(
      within(screen.getByTestId("marka-tenyek")).getByText("80 termék"),
    ).toBeTruthy()
  })

  it("the facts are compact rows on the phone (one column) and four columns on the desktop", () => {
    rajzol(marka({ facts: [{ value: "Lengyelország", label: "származás" }] }))
    const sor = screen.getByTestId("marka-tenyek")
    expect(sor.className).toContain("grid-cols-1")
    expect(sor.className).toContain("small:grid-cols-4")
  })

  it("the tiles and the chips filter INSIDE the brand page: the chips are plain full-load links to ?kategoria=, the active one is marked, 'Összes' is the plain page", () => {
    rajzol(
      marka({ accent_color: "#6b2f8f" }),
      [
        csempe,
        {
          ...csempe,
          id: "c2",
          nev: "Só",
          handle: "so",
          href: "/marka/aquaforest?kategoria=so#termekek",
        },
      ],
      "so",
    )
    const chipek = within(screen.getByTestId("marka-chipek")).getAllByRole(
      "link",
    )
    expect(chipek.map((a) => a.textContent)).toEqual([
      "Összes",
      "Nyomelemek",
      "Só",
    ])
    expect(chipek.map((a) => a.getAttribute("href"))).toEqual([
      "/hu/marka/aquaforest#termekek",
      "/hu/marka/aquaforest?kategoria=nyomelemek#termekek",
      "/hu/marka/aquaforest?kategoria=so#termekek",
    ])
    expect(chipek.map((a) => a.getAttribute("aria-current"))).toEqual([
      null,
      null,
      "true",
    ])
    // on the phone the chips scroll sideways like the category page's quick bar: no wrapping into rows (Picasso 74354)
    const sorLista = screen.getByTestId("marka-chipek")
    expect(sorLista.className).toContain("overflow-x-auto")
    expect(sorLista.className).not.toContain("flex-wrap")
    // the tile cards are the same filter links (not the category page)
    const csempeLinkek = within(
      screen.getByTestId("marka-csempek"),
    ).getAllByRole("link")
    expect(csempeLinkek.map((a) => a.getAttribute("href"))).toEqual([
      "/hu/marka/aquaforest?kategoria=nyomelemek#termekek",
      "/hu/marka/aquaforest?kategoria=so#termekek",
    ])
    cleanup()
    rajzol(marka({ accent_color: "#6b2f8f" }))
    expect(
      within(screen.getByTestId("marka-chipek"))
        .getAllByRole("link")[0]
        .getAttribute("aria-current"),
    ).toBe("true")
    cleanup()
    rajzol(marka({ accent_color: "#6b2f8f" }), [])
    expect(screen.queryByTestId("marka-chipek")).toBeNull()
  })
})
