import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/categories/vizkezeles",
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@lib/data/cart", () => ({ addToCart: vi.fn() }))
vi.mock("@lib/data/megnezett-termekek", () => ({
  megnezettKartyak: vi.fn().mockResolvedValue([]),
}))

import { translator } from "@lib/i18n/dictionary"

import ListaLap, { type ListaLapProps } from "./lista-lap"

afterEach(cleanup)

/**
 * AZ A V2 KATEGORIA NEZET A KOZOS LISTA-LAPON (task commerce-a2-kategoria; mockup `irany-A/kategoria`). MI PIROSIT: ha az `a2` nelkul az oldal valtozna (a regi fej, a regi kartya); ha az `a2` mellett a
 * darabszam vagy a rendezes elhagyna a cim sorat (a mockup egy sorban mutatja); ha a gyors-kategoria chip nem tojasdad alaku volna, vagy az Osszes chip nem az aktiv; ha a racs nem az A karyat adna a muszaki
 * termekeknek, vagy az elo allat a sajat kartyajat vesztene el; ha a "Nemreg nezted" sor nem lenne a lap alatt; ha a ket kategoria-sav az `a2`-ben ketszer mutatna darabszamot.
 */
const termek = (n: number) =>
  ({
    id: `prod_${n}`,
    handle: `termek-${n}`,
    title: `Teszt termék ${n}`,
    thumbnail: null,
    images: [],
    variants: [{ id: `v${n}` }],
  }) as never

const props = (o: Partial<ListaLapProps> = {}): ListaLapProps => ({
  t: translator("hu"),
  morzsa: [
    { id: "termekek", nev: "Termékek", href: "/store" },
    { id: "kat", nev: "Vízkezelés" },
  ],
  cim: "Vízkezelés",
  eloAllat: false,
  sav: {
    osszes: true,
    elemek: [
      { id: "a", nev: "Szűrőanyagok", href: "/categories/a", aktiv: false },
      {
        id: "b",
        nev: "Baktériumkultúrák",
        href: "/categories/b",
        aktiv: false,
      },
    ],
  },
  count: 121,
  page: 1,
  rendezes: "created_at",
  szuroAktiv: false,
  szuroNyitva: false,
  torlesHref: "/categories/vizkezeles",
  keresoAction: "/hu/store",
  kategoriak: [],
  markaLista: [],
  markak: [],
  markaLink: () => "/x",
  products: [termek(1), termek(2), termek(3)],
  eloAllatKartya: () => false,
  uresSzoveg: "nincs",
  kovetkezoHref: null,
  ...o,
})

const A2 = { countryCode: "hu", t: translator("hu") }

describe("a lista-lap az A v2 nézetben", () => {
  it("a cím, a darabszám és a rendezés EGY sorban áll, és a darabszám csak egyszer szerepel", () => {
    render(<ListaLap {...props({ a2: A2 })} />)
    const fej = screen.getByTestId("a2-kategoria-fej")
    expect(within(fej).getByTestId("category-page-title").textContent).toBe(
      "Vízkezelés",
    )
    expect(within(fej).getByTestId("kategoria-termekszam").textContent).toBe(
      "121 termék",
    )
    expect(within(fej).getByTestId("commerce-rendezes")).toBeTruthy()
    expect(screen.getAllByTestId("kategoria-termekszam")).toHaveLength(1)
    expect(screen.getAllByTestId("commerce-rendezes")).toHaveLength(1)
  })

  /**
   * A RENDEZO ES A SZURO KERESOMEZOJE LEKEREKITETT, 44 PX (Picasso 72199: szogletes, fekete szegelyu volt, mikozben a gombok, chipek, kartyak lekerekitettek). MI PIROSIT: ha az A v2 nezet rendezoje ujra szogletes/fekete
   * szegelyu / 50 px lenne; ha a szuro kereso-doboza ujra szogletes, szurkes hattereu maradna; ha a REGI nezet (kapcsolo nelkul) megvaltozna.
   */
  it("a rendezo és a szűrő keresőmezeje az A v2 nézetben 44 px-es, 8 px-es sarkú, --line szegélyű; a régi nézet változatlan", () => {
    const { unmount } = render(<ListaLap {...props({ a2: A2 })} />)
    const doboz = screen.getByTestId("commerce-rendezes").closest("label")!
    expect(doboz.className).toContain("rounded-[var(--r-btn)]")
    expect(doboz.className).toContain("border-tk-field")
    expect(doboz.className).not.toContain("border-tk-line")
    expect(doboz.className).toContain("h-[var(--touch)]")
    expect(doboz.className).not.toMatch(/border-acr-slate|h-\[50px\]/)
    const kereso = document.getElementById("kategoria-kereso")!.closest("form")!
    expect(kereso.className).toContain("rounded-[var(--r-btn)]")
    expect(kereso.className).toContain("min-h-[var(--touch)]")
    expect(kereso.className).not.toContain("bg-acr-mist")
    // A KERET 3:1 (WCAG 1.4.11, barracuda 72340): a mezo-keret token, NEM a --line; a FOKUSZ lathato (3 px --focus gyuru + a keret --focus-ra valt), a mezon nincs ures fokusz
    expect(kereso.className).toContain("border-tk-field")
    expect(kereso.className).not.toContain("border-tk-line")
    for (const mezo of [doboz, kereso]) {
      expect(mezo.className).toContain("focus-within:border-tk-focus")
      expect(mezo.className).toContain("focus-within:outline-[3px]")
      expect(mezo.className).toContain(
        "focus-within:[outline-color:var(--focus)]",
      )
    }
    // rovidebb helyorzo az A v2-ben (nem vagodik le), a Szures cim a h3 szerep (600)
    expect(
      (document.getElementById("kategoria-kereso") as HTMLInputElement)
        .placeholder,
    ).toBe("Termék vagy márka")
    expect(screen.getByRole("heading", { name: "Szűrés" }).className).toContain(
      "text-h3",
    )
    unmount()
    render(<ListaLap {...props()} />)
    const regi = screen.getByTestId("commerce-rendezes").closest("label")!
    expect(regi.className).toContain("border-acr-slate")
    expect(
      (document.getElementById("kategoria-kereso") as HTMLInputElement)
        .placeholder,
    ).toBe("Keresés termék vagy márka alapján…")
    expect(regi.className).toContain("h-[50px]")
    expect(
      document.getElementById("kategoria-kereso")!.closest("form")!.className,
    ).toContain("bg-acr-mist")
  })

  /**
   * A SZURO-SOROK JELOLONEGYZETE (Picasso 72343; barracuda 72340: a mezo-keret 3:1): 24 px, --field-border keret, bekapcsolva tinta kitoltes es feher pipa; a sor 44 px, torzs szerepu. MI PIROSIT: ha a jelolo az A v2-ben
   * ujra a regi 15 px-es doboz lenne; ha a bekapcsolt nem kapna pipat / tintat; ha a keret a --line-ra esne vissza; ha a regi nezet (kapcsolo nelkul) megvaltozna; ha a szuro cime nem a h3 szerep.
   */
  it("a márka-szűrő jelölőnégyzete az A v2 nézetben 24 px, mező-keretű, a bekapcsolt tintás pipával; a régi nézet változatlan", () => {
    const sorok = {
      markaLista: [
        { id: "m1", nev: "Triton", szam: 3 },
        { id: "m2", nev: "BlueLife", szam: 2 },
        // a "Tovabbi N marka" lenyilo csak MARKA_ELSO (8) felett all
        ...Array.from({ length: 8 }, (_, i) => ({
          id: `x${i}`,
          nev: `Marka ${i}`,
          szam: 1,
        })),
      ],
      markak: ["m1"],
    }
    const { unmount } = render(
      <ListaLap {...props({ a2: A2, szuroAktiv: true, ...sorok })} />,
    )
    const jelolok = screen.getAllByTestId("szuro-jelolo")
    const be = jelolok.find((j) => j.querySelector("svg"))!
    const ki = jelolok.find((j) => !j.querySelector("svg"))!
    for (const j of [be, ki]) expect(j.className).toContain("h-6 w-6")
    expect(be.className).toContain("bg-tk-ink")
    expect(be.querySelector("svg")!.getAttribute("stroke")).toBe("#fff")
    expect(ki.className).toContain("border-tk-field")
    expect(ki.className).not.toMatch(/border-tk-line|bg-acr-mist/)
    const sor = ki.closest("a")!
    expect(sor.className).toContain("min-h-[var(--touch)]")
    expect(sor.className).toContain("text-body")
    expect(screen.getByRole("heading", { name: "Márka" }).className).toContain(
      "text-h3",
    )
    // a "Torles" es a "Tovabbi N marka" a kozos LINK (tinta, vekony alahuzas), nem a regi kek (Picasso 72404: ket link-stilus egy oldalon)
    const tovabbi = document.querySelector("summary")!
    const torles = screen.getByText("Törlés")
    expect(torles.className).toContain("underline")
    // onallo kezelo-elem: 44 px erintesi magassag (barracuda 72456)
    expect(torles.className).toContain("min-h-[var(--touch)]")
    expect(torles.className).toContain("text-tk-ink")
    expect(torles.className).not.toContain("text-acr-ocean")
    expect(tovabbi.className).toContain("underline")
    expect(tovabbi.className).toContain("min-h-[var(--touch)]")
    expect(tovabbi.className).toContain("text-tk-ink")
    expect(tovabbi.className).not.toContain("text-acr-ocean")
    unmount()
    render(<ListaLap {...props({ ...sorok })} />)
    expect(screen.queryByTestId("szuro-jelolo")).toBeNull()
    const regi = screen.getByText("Triton").closest("a")!
    expect(regi.querySelector("span span")!.className).toContain(
      "h-[15px] w-[15px]",
    )
    expect(regi.className).not.toContain("min-h-[var(--touch)]")
  })

  it("a gyors-kategória chipek tojásdad alakúak, az Összes az aktív, a többi link", () => {
    render(<ListaLap {...props({ a2: A2 })} />)
    const sav = screen.getByTestId("gyors-kategoriak")
    const osszes = within(sav).getByText("Összes")
    expect(osszes.className).toContain("rounded-full")
    expect(osszes.getAttribute("aria-current")).toBe("page")
    const link = within(sav).getByRole("link", { name: "Szűrőanyagok" })
    expect(link.className).toContain("rounded-full")
  })

  it("a műszaki termékek az A kártyát kapják, négy oszlopos rácson", () => {
    render(<ListaLap {...props({ a2: A2 })} />)
    expect(screen.getAllByTestId("a2-kartya")).toHaveLength(3)
    expect(screen.queryByTestId("commerce-termek-kartya")).toBeNull()
    expect(screen.getByTestId("category-products-list").className).toContain(
      "large:grid-cols-4",
    )
  })

  it("az élő állat a SAJÁT kártyáját kapja az A v2 nézetben is", () => {
    render(
      <ListaLap
        {...props({ a2: A2, eloAllat: true, eloAllatKartya: () => true })}
      />,
    )
    expect(screen.queryByTestId("a2-kartya")).toBeNull()
    expect(
      screen.getAllByTestId("category-product-card-livestock"),
    ).toHaveLength(3)
  })

  it("a sáv, ha nincs benne chip, el is marad (az A v2 nézetben nincs üres sáv)", () => {
    render(
      <ListaLap {...props({ a2: A2, sav: { osszes: false, elemek: [] } })} />,
    )
    expect(screen.queryByTestId("gyors-kategoriak")).toBeNull()
  })

  it("a régi nézet, ha nincs `a2`: a régi fej, a régi kártya, a darabszám a sávban", () => {
    render(<ListaLap {...props()} />)
    expect(screen.queryByTestId("a2-kategoria-fej")).toBeNull()
    expect(screen.queryByTestId("a2-kartya")).toBeNull()
    expect(screen.getAllByTestId("commerce-termek-kartya")).toHaveLength(3)
    expect(
      within(
        screen.getByTestId("gyors-kategoriak").parentElement!.parentElement!,
      ).getByTestId("kategoria-termekszam").textContent,
    ).toBe("121 termék")
    expect(
      screen.getByTestId("gyors-kategoriak").querySelector("a")!.className,
    ).not.toContain("rounded-full")
  })
})

/**
 * THE CATEGORY'S OWN PICTURE AND THE SUB-CATEGORY TILES (test shop walk, 2026-12-24). Above the tiles the picture stood alone, without
 * a caption, and read as one more tile without a name. FAILS IF it stands above the tiles again, or goes away where there are none.
 */
describe("the category picture next to the sub-category tiles", () => {
  const csempek = [
    {
      id: "a",
      nev: "Szűrőanyagok",
      href: "/categories/a",
      kep: null,
      alkategoriak: [],
    },
  ]

  it("is drawn on a category without tiles", () => {
    render(<ListaLap {...props({ a2: A2, kep: "/kep.jpg" })} />)
    expect(screen.getByTestId("kategoria-kep")).toBeInTheDocument()
  })

  it("is left out where the tiles follow", () => {
    render(<ListaLap {...props({ a2: A2, kep: "/kep.jpg", csempek })} />)
    expect(screen.getByTestId("a2-kategoria-csempek")).toBeInTheDocument()
    expect(screen.queryByTestId("kategoria-kep")).toBeNull()
  })
})
