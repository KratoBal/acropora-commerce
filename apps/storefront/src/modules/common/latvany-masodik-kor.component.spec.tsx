import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

import type { Marka } from "@lib/data/brands"
import type { TartalomOldal } from "@lib/data/tartalom"
import { translator } from "@lib/i18n/dictionary"
import EloAllatKartya from "@modules/categories/templates/commerce/elo-allat-kartya"
import KategoriaCsempek from "@modules/categories/templates/commerce/kategoria-csempek"
import CartTotals from "@modules/common/components/cart-totals"
import { MarkaListaLap } from "@modules/marka/marka-lista-lap"
import MarkaSablon from "@modules/marka/sablon/marka-sablon"
import ProductDescriptionTabs from "@modules/products/components/product-description-tabs"
import { TartalomOldalSablon } from "@modules/tartalom/tartalom-oldal"
import Carousel from "@modules/uj-kezdolap/carousel"

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", "https://x.y"))
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

/*
  A LATVANYHIBAK MASODIK KORE (kartya 41321035; a teszt boltban 2026-12-29-en visszamerve). MI PIROSIT: ha az A v2 elo-allat kartya ujra szogletes, barna gombos; ha a telefonon a csempek megint egymas
  ala torlodnak; ha a kis hero-csempe neve a kepre irodik; ha a leiras kozcime vagy listaja elveszti a tagolast; ha a marka-fej kep nelkul is 460 px magas; ha a markalista az A v2-ben a regi fejet
  rajzolja; ha a cikk cime nem a szoveg oszlopaban all.
*/
const termek = {
  id: "prod_1",
  handle: "amphiprion",
  title: "Amphiprion ocellaris",
  thumbnail: null,
  images: [],
  metadata: {},
  variants: [{ id: "v1" }],
} as never

describe("az élő állat kártyája (5. sor)", () => {
  it("az A v2-ben a kerek, körvonalas gombos kártya", () => {
    render(<EloAllatKartya product={termek} kerek />)
    const kartya = screen.getByTestId("category-product-card-livestock")
    expect(kartya.className).toContain("rounded-[var(--r-card)]")
    expect(kartya.className).not.toContain("border-acr-line")
    const gomb = screen.getByTestId("kartya-reszletek")
    expect(gomb.className).toContain("rounded-[var(--r-btn)]")
    expect(gomb.className).not.toContain("bg-acr-heritage")
  })

  it("nélküle a régi, szögletes kártya marad", () => {
    render(<EloAllatKartya product={termek} />)
    expect(
      screen.getByTestId("category-product-card-livestock").className,
    ).toContain("border-acr-line")
  })
})

const csempe = {
  id: "c1",
  nev: "Bohóchalak",
  handle: "bohochalak",
  href: "/categories/bohochalak",
  kep: null,
  alkategoriak: [],
}

describe("az alkategória-csempék telefonon (8. sor)", () => {
  it("`sorban`: egy vízszintesen görgethető sor, 512 px alatt", () => {
    render(<KategoriaCsempek csempek={[csempe]} cim="Alkategóriák" sorban />)
    const racs = screen.getByTestId("kategoria-csempek")
    expect(racs.className).toContain("max-xsmall:overflow-x-auto")
    expect(racs.className).toContain("max-xsmall:[&>li]:shrink-0")
  })

  it("nélküle a rács marad (márkaoldal, összes kategória)", () => {
    render(<KategoriaCsempek csempek={[csempe]} cim="Alkategóriák" />)
    expect(screen.getByTestId("kategoria-csempek").className).not.toContain(
      "max-xsmall:",
    )
  })
})

describe("a nyitóoldal kis csempéje és a szünet gomb (10. és 17. sor)", () => {
  const dia = (n: number) => ({
    eyebrow: "Termék",
    title: `Dia ${n}`,
    caption: "7 900 Ft",
    caption2: null,
    cta_href: null,
    image_url: "https://x.y/static/k.jpg",
    image_alt: "kép",
  })

  it("a kis csempe szövege telefonon a kép alatt áll, a nagyé a képen marad", () => {
    render(<Carousel diak={[dia(1), dia(2), dia(3)] as never} />)
    const [nagy, kicsi] = screen.getAllByTestId("uj-carousel-szoveg")
    expect(nagy!.className).not.toContain("max-xsmall:static")
    expect(kicsi!.className).toContain("max-xsmall:static")
    const kep = within(
      screen.getAllByTestId("uj-carousel-csempe")[1]!,
    ).getByRole("img")
    expect(kep.className).toContain("max-xsmall:h-[130px]")
  })

  it("telefonon a kis csempe magassága nem függ a szövegtől (a carousel váltásakor nem ugrik a lap)", () => {
    render(<Carousel diak={[dia(1), dia(2), dia(3)] as never} />)
    const [, kicsi] = screen.getAllByTestId("uj-carousel-csempe")
    expect(kicsi!.className).toContain("max-xsmall:min-h-[246px]")
    expect(within(kicsi!).getByText("7 900 Ft").className).toContain(
      "max-xsmall:line-clamp-1",
    )
  })

  it("kép nélkül a kis csempe szövege alul marad, a címke alatt, a magasság ugyanaz", () => {
    const kepNelkul = { ...dia(2), image_url: null }
    render(<Carousel diak={[dia(1), kepNelkul, dia(3)] as never} />)
    const [, kicsi] = screen.getAllByTestId("uj-carousel-csempe")
    const szoveg = within(kicsi!).getByTestId("uj-carousel-szoveg")
    expect(szoveg.className).toContain("absolute")
    expect(szoveg.className).not.toContain("max-xsmall:static")
    expect(kicsi!.className).toContain("max-xsmall:min-h-[246px]")
  })

  it("a szünet gomb telefonon ikon, a neve a felirat marad", () => {
    // without `matchMedia` the carousel assumes reduced motion and draws no pause button
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    render(<Carousel diak={[dia(1), dia(2), dia(3), dia(4)] as never} />)
    const gomb = screen.getByTestId("uj-carousel-szunet")
    expect(gomb.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true")
    expect(gomb.querySelector("span")?.className).toBe("max-xsmall:sr-only")
    expect(gomb.textContent).toBe("Szünet")
  })
})

describe("a termékleírás tagolása (11. sor)", () => {
  it("a közcím félkövér, fölötte hely, a lista pontozott", () => {
    render(
      <ProductDescriptionTabs description="<h4>Ajánlott adagolás</h4><ul><li>0,5 ml</li></ul>" />,
    )
    const doboz = screen.getByTestId("product-description")
    expect(doboz.className).toContain("[&_:is(h2,h3,h4,h5)]:font-semibold")
    expect(doboz.className).toContain("[&_:is(h2,h3,h4,h5)]:mt-5")
    expect(doboz.className).toContain("[&_ul]:list-disc")
  })
})

const marka = (over: Partial<Marka> = {}): Marka => ({
  name: "Fauna Marin",
  handle: "fauna-marin",
  description: null,
  intro: null,
  seo_title: null,
  meta_description: null,
  logo_url: null,
  website_url: null,
  updated_at: null,
  ...over,
})

describe("a márkaoldal feje (13. sor)", () => {
  const rajzol = (m: Marka) =>
    render(
      <MarkaSablon
        marka={m}
        t={translator("hu")}
        csempek={[]}
        termekDb={null}
        aktivKategoria={null}
      >
        <div />
      </MarkaSablon>,
    )

  it("kép nélkül telefonon a tartalom adja a magasságot, asztalon marad a 420 px", () => {
    rajzol(marka())
    const fej = screen.getByTestId("marka-hero")
    expect(fej.className).not.toContain("min-h-[460px]")
    expect(fej.className).toContain("small:min-h-[420px]")
  })

  it("képpel marad a 460 px: ott a hely a kép", () => {
    rajzol(marka({ hero_image_url: "https://x.y/static/h.jpg" } as never))
    expect(screen.getByTestId("marka-hero-kep")).toBeTruthy()
    expect(screen.getByTestId("marka-hero").className).toContain(
      "min-h-[460px]",
    )
  })
})

describe("a márkalista az A v2-ben (15. sor)", () => {
  const MARKAK = [{ name: "Aqua Medic", handle: "aqua-medic" }]

  it("a kategóriaoldal cím-stílusa, széle és háttere", () => {
    render(<MarkaListaLap markak={MARKAK} a2 />)
    const lap = screen.getByTestId("marka-lista-lap")
    expect(lap.className).toContain("bg-tk-bg")
    expect(lap.querySelector("h1")?.className).toBe("text-h1 text-tk-ink")
    expect(lap.querySelector("header")?.className).toContain("small:px-16")
    expect(lap.querySelector("nav")?.className).toContain("small:px-16")
    expect(lap.querySelector("ol")?.className).not.toContain("uppercase")
  })

  it("a kapcsoló nélkül a régi lap", () => {
    render(<MarkaListaLap markak={MARKAK} />)
    expect(screen.getByTestId("marka-lista-lap").className).toContain(
      "bg-acr-shell",
    )
  })
})

describe("a Tudástár cikk feje (19. sor)", () => {
  it("a cím, a dátum és a visszaút a szöveg oszlopában áll", () => {
    render(
      <TartalomOldalSablon
        a2
        oldal={
          {
            kind: "ARTICLE",
            handle: "nano",
            title: "Nano vagy nem nano?",
            summary: null,
            cover_image_url: null,
            cover_image_alt: null,
            published_at: "2026-10-06T10:00:00.000Z",
            updated_at: null,
            body_html: "<p>Szöveg.</p>",
          } as TartalomOldal
        }
      />,
    )
    const fej = screen.getByTestId("tartalom-fej")
    const torzs = screen.getByTestId("tartalom-torzs")
    for (const osztaly of [
      "mx-auto",
      "w-full",
      "max-w-[68ch]",
      "text-[17px]",
    ]) {
      expect(fej.className).toContain(osztaly)
      expect(torzs.className).toContain(osztaly)
    }
    expect(fej.querySelector("h1")).toBeTruthy()
    expect(within(fej).getByTestId("tartalom-datum")).toBeTruthy()
    expect(within(fej).getByTestId("tartalom-vissza")).toBeTruthy()
  })
})

describe("a fizetendő végösszeg (18. sor)", () => {
  it("az ellenőrzés lépésén is félkövér", () => {
    render(
      <CartTotals
        totals={{
          currency_code: "huf",
          item_subtotal: 944.88,
          item_tax_total: 255.12,
          shipping_subtotal: 0,
          discount_subtotal: 0,
          tax_total: 255.12,
          total: 1200,
        }}
      />,
    )
    expect(screen.getByTestId("cart-total").className).toContain(
      "font-semibold",
    )
  })
})
