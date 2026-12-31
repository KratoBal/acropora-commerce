import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))

import Carousel, { VALTAS_MS, type CarouselDia } from "./index"

const dia = (n: number, over: Partial<CarouselDia> = {}): CarouselDia => ({
  eyebrow: "Termék",
  title: `Dia ${n}`,
  caption: `Felirat ${n}`,
  caption2: "",
  cta_href: `/hu/termek/dia-${n}`,
  image_url: `https://x.test/${n}.jpg`,
  image_alt: `Kép ${n}`,
  ...over,
})
const diak = (n: number) => Array.from({ length: n }, (_, i) => dia(i + 1))
const cimek = () =>
  screen.getAllByTestId("uj-carousel-csempe").map((e) => e.textContent ?? "")

const redukalt = (igen: boolean) =>
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((q: string) => ({
      matches: igen && q.includes("reduced-motion"),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  )

beforeEach(() => {
  vi.useFakeTimers()
  redukalt(false)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/**
 * A FELSO CAROUSEL (A v2; Luca/Balazs: harom csempe egyutt, 7 mp, egerre megall, pottyok, nyilak, csokkentett mozgasnal nincs automata). MI PIROSIT: ha nem harom csempe latszik egyszerre; ha nem
 * 7 masodperc utan lep (tobbszor, kevesebbszer); ha az eger alatt is lep, vagy elhagyas utan nem folytatja; ha csokkentett mozgasnal lep; ha a pottyok/nyilak nem lapoznak; ha ures lista is
 * kirajzol valamit; ha egyetlen dianal lapozot mutat; ha a kep nelkuli dia hibat dob.
 */
describe("Carousel", () => {
  it("nothing for no slides", () => {
    const { container } = render(<Carousel diak={[]} />)
    expect(container.firstChild).toBeNull()
  })

  it("three tiles together, the first is the large one, and a single slide has no pager", () => {
    render(<Carousel diak={diak(4)} />)
    expect(cimek()).toHaveLength(3)
    expect(cimek()[0]).toContain("Dia 1")
    cleanup()
    render(<Carousel diak={diak(1)} />)
    expect(cimek()).toHaveLength(1)
    expect(screen.queryByLabelText("Következő")).toBeNull()
  })

  // a stage-kepen latszott (13.): a kicsi csempek nem toltottek ki a racs soraikat, mert a csempe es a kore tett elem nem volt `h-full`
  it("every tile and its grid cell fill the grid row (the small tiles are half the large one, not a short strip)", () => {
    render(<Carousel diak={diak(4)} />)
    for (const csempe of screen.getAllByTestId("uj-carousel-csempe")) {
      expect(csempe.className).toContain("h-full")
      expect(csempe.parentElement?.className).toContain("h-full")
    }
  })

  // Balazs 2026-12-13 18:53 UTC ("itt eleg nagy az ures hely"): a kategoria-oszlop magasabb a carouselnel, a racs sora az oszlop magassaga, a carousel
  // pedig a sor tetejen allt meg: a lapozo alatt ~85 px ures sav. A carousel a sor teljes magassagat kitolti, a csempek viszik a tobbletet.
  it("fills the height of its grid row: the section is a full-height column and the tile grid takes the spare room", () => {
    render(<Carousel diak={diak(3)} />)
    const szekcio = screen.getByTestId("uj-carousel")
    expect(szekcio.className).toContain("h-full")
    expect(szekcio.className).toContain("flex-col")
    const racs = szekcio.firstElementChild as HTMLElement
    expect(racs.className).toContain("flex-1")
  })

  it("marks its control row, so the floating assistant steps aside instead of covering an arrow", () => {
    const { container } = render(<Carousel diak={diak(4)} />)
    const sor = container.querySelector("[data-sarok-szabad]")
    // the two arrows, the pause and a dot for every slide
    expect(sor?.querySelectorAll("button")).toHaveLength(7)
  })

  it("steps every 7 seconds, rolling the three tiles by one", () => {
    // a kovetelmeny maga: HET masodperc (a konstansra hivatkozo lepesek onmagukban nem fognak meg egy elirt erteket)
    expect(VALTAS_MS).toBe(7000)
    render(<Carousel diak={diak(4)} />)
    act(() => void vi.advanceTimersByTime(VALTAS_MS - 1))
    expect(cimek()[0]).toContain("Dia 1")
    act(() => void vi.advanceTimersByTime(1))
    expect(cimek()[0]).toContain("Dia 2")
    expect(cimek()[2]).toContain("Dia 4")
    act(() => void vi.advanceTimersByTime(VALTAS_MS))
    expect(cimek()[0]).toContain("Dia 3")
  })

  it("stops under the mouse and carries on after it leaves", () => {
    render(<Carousel diak={diak(4)} />)
    const sav = screen.getByTestId("uj-carousel")
    fireEvent.mouseEnter(sav)
    act(() => void vi.advanceTimersByTime(VALTAS_MS * 3))
    expect(cimek()[0]).toContain("Dia 1")
    expect(sav.getAttribute("data-automata")).toBe("all")
    fireEvent.mouseLeave(sav)
    act(() => void vi.advanceTimersByTime(VALTAS_MS))
    expect(cimek()[0]).toContain("Dia 2")
  })

  it("reduced motion: no automatic stepping, the pager still works", () => {
    redukalt(true)
    render(<Carousel diak={diak(4)} />)
    act(() => void vi.advanceTimersByTime(VALTAS_MS * 3))
    expect(cimek()[0]).toContain("Dia 1")
    fireEvent.click(screen.getByLabelText("Következő"))
    expect(cimek()[0]).toContain("Dia 2")
  })

  it("the arrows and the dots page, wrapping around", () => {
    render(<Carousel diak={diak(4)} />)
    fireEvent.click(screen.getByLabelText("Előző"))
    expect(cimek()[0]).toContain("Dia 4")
    fireEvent.click(screen.getByLabelText("3. oldal"))
    expect(cimek()[0]).toContain("Dia 3")
    expect(screen.getByLabelText("3. oldal").getAttribute("aria-current")).toBe(
      "true",
    )
  })

  it("a slide without a photo or a link still renders, the video tile shows its length", () => {
    render(
      <Carousel
        diak={[
          dia(1, { image_url: null, cta_href: null }),
          dia(2, { eyebrow: "YouTube", caption2: "8:42" }),
        ]}
      />,
    )
    expect(cimek()).toHaveLength(2)
    expect(cimek()[1]).toContain("8:42")
  })

  it("a YouTube slide leads out: an external anchor in a new tab, not a country-prefixed shop link", () => {
    render(
      <Carousel
        diak={[
          dia(1, {
            eyebrow: "YouTube",
            cta_href: "https://www.youtube.com/@acropora",
          }),
          dia(2),
          dia(3),
        ]}
      />,
    )
    const [nagy] = screen.getAllByTestId("uj-carousel-csempe")
    expect(nagy!.getAttribute("href")).toBe("https://www.youtube.com/@acropora")
    expect(nagy!.getAttribute("target")).toBe("_blank")
    expect(nagy!.getAttribute("rel")).toBe("noopener noreferrer")
    const [, masodik] = screen.getAllByTestId("uj-carousel-csempe")
    expect(masodik!.getAttribute("target")).toBeNull()
  })

  /*
    A LATHATO SZUNET / LEJATSZAS GOMB (Picasso Mozgas, 14. sor): megall a gombra is (nem csak egerre es fokuszra), `aria-pressed` jelzi, es a lejatszas ujra indit. MI PIROSIT: ha a gomb nem all meg; ha a nyomott allapot
    nem latszik (`aria-pressed`, felirat); ha a lejatszas nem folytatja; ha csokkentett mozgasnal is latszik (ott nincs automata lepes).
  */
  it("the visible pause button stops the carousel and the play press resumes it", () => {
    render(<Carousel diak={diak(4)} />)
    const gomb = screen.getByTestId("uj-carousel-szunet")
    expect(gomb.textContent).toBe("Szünet")
    expect(gomb.getAttribute("aria-pressed")).toBe("false")
    fireEvent.click(gomb)
    expect(gomb.getAttribute("aria-pressed")).toBe("true")
    expect(gomb.textContent).toBe("Lejátszás")
    expect(
      screen.getByTestId("uj-carousel").getAttribute("data-automata"),
    ).toBe("all")
    act(() => void vi.advanceTimersByTime(VALTAS_MS * 3))
    expect(cimek()[0]).toContain("Dia 1")
    fireEvent.click(gomb)
    expect(gomb.getAttribute("aria-pressed")).toBe("false")
    act(() => void vi.advanceTimersByTime(VALTAS_MS))
    expect(cimek()[0]).toContain("Dia 2")
  })

  it("reduced motion: no pause button (there is no automatic stepping to pause)", () => {
    redukalt(true)
    render(<Carousel diak={diak(4)} />)
    expect(screen.queryByTestId("uj-carousel-szunet")).toBeNull()
  })

  /*
    A DIA CIMKEJE AZ A v2 CIMKE-SZEREPE (Picasso 73225): mondatkezdo, 13/600 (`text-label`), nem a regi 11 px-es nagybetus tracking; az elolenyes zold a kartyak --ok szine (a feher 13 px felirat AA). MI PIROSIT: ha a cimke megint
    nagybetus / 11 px; ha az elolenyes cimke visszaesik a 4,38:1-es zoldre.
  */
  it("the tile label is the A v2 label role (sentence case 13/600), the animal label on the AA green", () => {
    render(
      <Carousel
        diak={[dia(1, { eyebrow: "Élőlény" }), dia(2, { eyebrow: "Termék" })]}
      />,
    )
    const cimkek = screen.getAllByTestId("uj-carousel-cimke")
    for (const c of cimkek) {
      expect(c.className).toContain("text-label")
      expect(c.className).not.toContain("uppercase")
      expect(c.className).not.toContain("text-[11px]")
    }
    expect(cimkek[0]!.className).toContain("bg-tk-ok")
    expect(cimkek[0]!.className).not.toContain("bg-a2-green")
  })
})

/**
 * A CAROUSEL KEPEI (T11-T12, commerce-audit-2026-12-16). MI PIROSIT: ha a Medusa `/static/` kepe nyersen menne; ha a kezdolap LCP-kepe (az elso oldal nagy
 * csempeje) nem kap `fetchpriority="high"`-t, vagy a kicsik is megkapjak; ha lapozas utan a masik oldal nagy kepe is kiemelt lenne.
 */
describe("Carousel images", () => {
  const HATTER = "https://commerce-stage.acropora.hu"
  beforeEach(() => vi.stubEnv("NEXT_PUBLIC_MEDUSA_BACKEND_URL", HATTER))
  afterEach(() => vi.unstubAllEnvs())
  const kepek = () =>
    screen
      .getAllByTestId("uj-carousel-csempe")
      .map((c) => c.querySelector("img")!)

  it("the shop's own photos go through the optimiser with sizes; only the first page's large photo is high priority", () => {
    render(
      <Carousel
        diak={Array.from({ length: 6 }, (_, i) =>
          dia(i + 1, { image_url: `${HATTER}/static/hero-${i + 1}.webp` }),
        )}
      />,
    )
    const [nagy, ...kicsik] = kepek()
    expect(nagy.getAttribute("src")).toMatch(/^\/_next\/image\?url=/)
    expect(nagy.getAttribute("srcset")).toBeTruthy()
    expect(nagy.getAttribute("sizes")).toContain("100vw")
    expect(nagy.getAttribute("fetchpriority")).toBe("high")
    expect(nagy.getAttribute("loading")).toBe("eager")
    for (const k of kicsik) {
      expect(k.getAttribute("src")).toMatch(/^\/_next\/image\?url=/)
      expect(k.getAttribute("fetchpriority")).toBeNull()
      expect(k.getAttribute("loading")).toBe("lazy")
    }
    fireEvent.click(screen.getByLabelText("2. oldal"))
    expect(kepek()[0].getAttribute("fetchpriority")).toBeNull()
  })

  it("an image from another host stays as it is (the optimiser would refuse it)", () => {
    render(<Carousel diak={diak(3)} />)
    const [nagy] = kepek()
    expect(nagy.getAttribute("src")).toBe("https://x.test/1.jpg")
    expect(nagy.getAttribute("srcset")).toBeNull()
    expect(nagy.getAttribute("fetchpriority")).toBe("high")
  })
})
