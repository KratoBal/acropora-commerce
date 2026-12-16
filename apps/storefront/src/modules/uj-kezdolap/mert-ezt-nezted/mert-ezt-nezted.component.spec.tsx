import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
const adat = vi.hoisted(() => ({ megnezettKiegeszitok: vi.fn() }))
vi.mock("@lib/data/uj-kezdolap-megnezett", () => adat)

import { MEGNEZETT_KULCS } from "@lib/util/megnezett"

import MertEztNezted from "./index"

beforeEach(() => {
  adat.megnezettKiegeszitok.mockReset()
  window.localStorage.clear()
})
afterEach(cleanup)

/**
 * A "MERT EZT NEZTED" SOR (A v2; acrobot 71375: bongeszobol, ures elozmenynel rejtve). MI PIROSIT: ha ures elozmenynel mégis lekerdezne vagy cimet rajzolna; ha nem az UTOLSO megnezett termeket
 * kerdezne; ha kiegeszito nelkuli termeknel ures sor maradna; ha a termek neve nem a cimben allna; ha egy hibas valasz kivetelt dobna a lapra.
 */
describe("MertEztNezted", () => {
  it("empty history: nothing is asked, nothing is shown", () => {
    const { container } = render(<MertEztNezted countryCode="hu" />)
    expect(adat.megnezettKiegeszitok).not.toHaveBeenCalled()
    expect(container.firstChild).toBeNull()
  })

  it("asks for the LAST viewed product and shows its accessories under its name", async () => {
    window.localStorage.setItem(
      MEGNEZETT_KULCS,
      JSON.stringify([
        { handle: "utolso", title: "Utolsó" },
        { handle: "regi", title: "Régi" },
      ]),
    )
    adat.megnezettKiegeszitok.mockResolvedValue({
      cim: "Fauna Marin Phos 0,04",
      termekek: [
        {
          id: "p1",
          handle: "tesztkeszlet",
          title: "Teszt készlet",
          thumbnail: null,
          ar: "4 300 Ft",
        },
      ],
    })
    render(<MertEztNezted countryCode="hu" />)
    const sor = await screen.findByTestId("uj-mert-ezt-nezted")
    expect(adat.megnezettKiegeszitok).toHaveBeenCalledWith("utolso", "hu")
    expect(sor.textContent).toContain(
      "Mert a Fauna Marin Phos 0,04 terméket nézted",
    )
    expect(sor.textContent).toContain("Teszt készlet")
    expect(sor.textContent).toContain("4 300 Ft")
    expect(sor.querySelector("a")?.getAttribute("href")).toBe(
      "/hu/termek/tesztkeszlet",
    )
  })

  /** A KEP KERET NELKUL ALL A FEHER KARTYAN (Picasso 72199: keret a keretben; a kategoria-lista kartyaja a minta). MI PIROSIT: ha a kep ujra sajat arnyek-keretet/sarkot/hatterszint kapna (a kozos Thumbnail doboza); ha elvagva (cover) jelenne meg a doboz helyett (contain); ha a nev nem a h3 szerep. */
  it("the photo has no frame of its own on the white card (contain, no shadow, no corner), the name is the h3 role", async () => {
    window.localStorage.setItem(
      MEGNEZETT_KULCS,
      JSON.stringify([{ handle: "utolso", title: "Utolsó" }]),
    )
    adat.megnezettKiegeszitok.mockResolvedValue({
      cim: "Utolsó",
      termekek: [
        {
          id: "p1",
          handle: "tesztkeszlet",
          title: "Teszt készlet",
          thumbnail: "https://x.test/kep.jpg",
          ar: "4 300 Ft",
        },
      ],
    })
    render(<MertEztNezted countryCode="hu" />)
    const kep = await screen.findByTestId("uj-valogattuk-kep")
    expect(kep.className).toContain("object-contain")
    const doboz = kep.parentElement!
    expect(doboz.className).not.toMatch(/shadow|rounded|p-4|bg-ui/)
    expect(doboz.className).toContain("aspect-[4/3]")
    expect(screen.getByText("Teszt készlet").className).toContain("text-h3")
    // a nev ket sornyi helyet foglal (egy soros nev ne tegye rovidebbre a kartyat, Picasso 72270) es a kartya a cella teljes magassaga
    expect(screen.getByText("Teszt készlet").className).toContain(
      "min-h-[calc(var(--lh-h3)*2em)]",
    )
    expect(screen.getByText("Teszt készlet").closest("a")!.className).toContain(
      "h-full",
    )
  })

  /** AZ ELO ALLAT FOTOJA KITOLTVE ALL, MINT A MOST ERKEZETT SORON (Picasso 72215): ugyanaz az allat ne legyen ket oldalon mas keppel. MI PIROSIT: ha az elo allat kartyaja contain-nel fekete teglalapot rajzolna; ha a csomagolt termek kepe elvagodna. */
  it("a live animal's photo fills the box (cover), a packaged product's stays whole (contain)", async () => {
    window.localStorage.removeItem(MEGNEZETT_KULCS)
    const kartya = (id: string, eloAllat: boolean) => ({
      id,
      handle: id,
      title: id,
      thumbnail: `https://x.test/${id}.jpg`,
      ar: "1 Ft",
      eloAllat,
    })
    render(
      <MertEztNezted
        countryCode="hu"
        valogatas={[kartya("hal", true), kartya("keszlet", false)]}
      />,
    )
    const kepek = await screen.findAllByTestId("uj-valogattuk-kep")
    const osztaly = (id: string) =>
      kepek.find((k) => k.getAttribute("src")?.includes(id))!.className
    expect(osztaly("hal")).toContain("object-cover")
    expect(osztaly("keszlet")).toContain("object-contain")
  })

  it("the shop's own thumbnail goes through the optimiser with sizes, lazily (T11)", async () => {
    window.localStorage.removeItem(MEGNEZETT_KULCS)
    vi.stubEnv(
      "NEXT_PUBLIC_MEDUSA_BACKEND_URL",
      "https://commerce-stage.acropora.hu",
    )
    try {
      render(
        <MertEztNezted
          countryCode="hu"
          valogatas={[
            {
              id: "a",
              handle: "a",
              title: "a",
              thumbnail: "https://commerce-stage.acropora.hu/static/a.webp",
              ar: "1 Ft",
              eloAllat: false,
            },
          ]}
        />,
      )
      const [kep] = await screen.findAllByTestId("uj-valogattuk-kep")
      expect(kep.getAttribute("src")).toMatch(/^\/_next\/image\?url=/)
      expect(kep.getAttribute("srcset")).toBeTruthy()
      expect(kep.getAttribute("sizes")).toContain("/ 6")
      expect(kep.getAttribute("loading")).toBe("lazy")
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it("a product without accessories, or a failing answer, shows nothing", async () => {
    window.localStorage.setItem(
      MEGNEZETT_KULCS,
      JSON.stringify([{ handle: "x", title: "X" }]),
    )
    adat.megnezettKiegeszitok.mockResolvedValue(null)
    const { container, rerender } = render(<MertEztNezted countryCode="hu" />)
    await waitFor(() =>
      expect(adat.megnezettKiegeszitok).toHaveBeenCalledTimes(1),
    )
    expect(container.firstChild).toBeNull()
    adat.megnezettKiegeszitok.mockRejectedValue(new Error("503"))
    rerender(<MertEztNezted countryCode="en-hu" />)
    await waitFor(() =>
      expect(adat.megnezettKiegeszitok).toHaveBeenCalledTimes(2),
    )
    expect(container.firstChild).toBeNull()
  })

  /*
    A "NEKED VALOGATTUK" ALAK (Balazs 2026-12-13 19:00 UTC: "random kivalasztott termekek jelenjenek meg"): ures elozmenynel, vagy ha az utolso megnezett termeknek nincs kiegeszitoje, a sor a kapott
    KESZLETBOL hatot mutat veletlen sorrendben, sajat cimmel. MI PIROSIT: ha ures elozmenynel az ures keszlet is sort rajzolna; ha a keszletbol nem hat darab, vagy mindig ugyanaz a sorrend jonne;
    ha a sajat cim hianyozna, vagy a valasztott sor a "Mert a ... nezted" cimet viselne; ha a keszleten kivuli termek bekerulne; ha kiegeszitoval rendelkezo megnezett termeknel a keszlet
    felulirna a kiegeszitoket; ha hiba vagy kiegeszito nelkuli termek eseten a sor eltunne ahelyett, hogy a keszletre esne.
  */
  describe("the picked row (random products)", () => {
    const keszlet = Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`,
      handle: `termek-${i}`,
      title: `Termék ${i}`,
      thumbnail: null,
      ar: `${i + 1} 000 Ft`,
    }))

    it("empty history: six of the pool, with its own title, linking to the product pages", async () => {
      render(<MertEztNezted countryCode="hu" valogatas={keszlet} />)
      const sor = await screen.findByTestId("uj-mert-ezt-nezted")
      expect(adat.megnezettKiegeszitok).not.toHaveBeenCalled()
      expect(sor.textContent).toContain("Neked válogattuk")
      expect(sor.textContent).not.toContain("Mert a")
      const linkek = Array.from(sor.querySelectorAll("a")).map((a) =>
        a.getAttribute("href"),
      )
      expect(linkek).toHaveLength(6)
      expect(new Set(linkek).size).toBe(6)
      for (const l of linkek) expect(l).toMatch(/^\/hu\/termek\/termek-\d+$/)
    })

    it("the six are picked at random, not always the first six", async () => {
      const kep = async () => {
        const { unmount } = render(
          <MertEztNezted countryCode="hu" valogatas={keszlet} />,
        )
        const sor = await screen.findByTestId("uj-mert-ezt-nezted")
        const lista = Array.from(sor.querySelectorAll("a")).map((a) =>
          a.getAttribute("href"),
        )
        unmount()
        return lista.join("|")
      }
      const valtozatok = new Set<string>()
      for (let i = 0; i < 12; i++) valtozatok.add(await kep())
      expect(valtozatok.size).toBeGreaterThan(1)
    })

    it("an empty pool and an empty history: nothing", () => {
      const { container } = render(
        <MertEztNezted countryCode="hu" valogatas={[]} />,
      )
      expect(container.firstChild).toBeNull()
    })

    it("a viewed product with companions keeps its own row; the pool does not replace it", async () => {
      window.localStorage.setItem(
        MEGNEZETT_KULCS,
        JSON.stringify([{ handle: "utolso", title: "Utolsó" }]),
      )
      adat.megnezettKiegeszitok.mockResolvedValue({
        cim: "Utolsó",
        termekek: [
          {
            id: "k1",
            handle: "kieg",
            title: "Kiegészítő",
            thumbnail: null,
            ar: null,
          },
        ],
      })
      render(<MertEztNezted countryCode="hu" valogatas={keszlet} />)
      const sor = await screen.findByTestId("uj-mert-ezt-nezted")
      expect(sor.textContent).toContain("Mert a Utolsó terméket nézted")
      expect(sor.textContent).not.toContain("Neked válogattuk")
      expect(sor.querySelectorAll("a")).toHaveLength(1)
    })

    it("a viewed product without companions, or a failing lookup, falls to the pool", async () => {
      window.localStorage.setItem(
        MEGNEZETT_KULCS,
        JSON.stringify([{ handle: "utolso", title: "Utolsó" }]),
      )
      adat.megnezettKiegeszitok.mockResolvedValue(null)
      render(<MertEztNezted countryCode="hu" valogatas={keszlet} />)
      expect(
        (await screen.findByTestId("uj-mert-ezt-nezted")).textContent,
      ).toContain("Neked válogattuk")
      cleanup()
      adat.megnezettKiegeszitok.mockRejectedValue(new Error("503"))
      render(<MertEztNezted countryCode="hu" valogatas={keszlet} />)
      expect(
        (await screen.findByTestId("uj-mert-ezt-nezted")).textContent,
      ).toContain("Neked válogattuk")
    })
  })
})
