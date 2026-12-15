import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  listProducts: vi.fn(),
  listCategories: vi.fn(),
}))
vi.mock("@lib/data/products", () => ({ listProducts: adat.listProducts }))
vi.mock("@lib/data/categories", () => ({
  listCategories: adat.listCategories,
}))
vi.mock("@modules/products/components/related-products/a2-kartya", () => ({
  default: ({
    product,
    gyorsKosar,
  }: {
    product: { title: string }
    gyorsKosar?: boolean
  }) => (
    <span data-testid="a2-kartya" data-gyors={String(gyorsKosar)}>
      {product.title}
    </span>
  ),
}))
vi.mock("@lib/data/regions", () => ({
  getRegion: vi.fn(async () => ({ id: "reg_1", currency_code: "huf" })),
}))
vi.mock("@modules/products/components/product-preview", () => ({
  default: ({ product }: { product: { title: string } }) => (
    <span data-testid="kartya">{product.title}</span>
  ),
}))
vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

import type { NemKaphatoTermek } from "@lib/data/nem-kaphato"

import NemKaphatoLap from "./nem-kaphato-lap"

/*
  A NEM KAPHATO TERMEK LAPJA (V4.2; acrobot 42186). MI PIROSIT: ha a gepi
  kategoria+marka jelolt a "helyette" cim ala kerul; ha kezzel megadott kapcsolat
  nelkul hianyzik a "nem talalunk kozvetlen helyettesitot" mondat; ha a kartyak
  sorrendje nem a hatter sorrendje; ha a kategoria-hivatkozas rossz helyre mutat.
*/
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

const termek = (id: string) => ({ id, title: `T ${id}` })
const alap: NemKaphatoTermek = {
  termek: {
    id: "prod_regi",
    title: "Régi tápoldat",
    handle: "regi-tapoldat",
    kategoria: { id: "pcat_1", name: "Tápoldatok", handle: "tapoldatok" },
  },
  helyette: ["prod_b", "prod_a"],
  hasonlo: ["prod_c"],
}

// a kategoriafa: a "Korallok" egy elo allat gyoker (a "Tápoldatok" nem)
const KATALOGUS = [
  { id: "pcat_1", name: "Tápoldatok", handle: "tapoldatok", mpath: "pcat_1" },
  { id: "pcat_k", name: "Korallok", handle: "korallok", mpath: "pcat_k" },
  {
    id: "pcat_w",
    name: "WYSIWYG",
    handle: "wysiwyg",
    parent_category_id: "pcat_k",
    mpath: "pcat_k.pcat_w",
  },
]
beforeEach(() => {
  adat.listCategories.mockResolvedValue(KATALOGUS)
})

async function rajzol(a: NemKaphatoTermek) {
  render(await NemKaphatoLap({ adat: a, countryCode: "hu" }))
}

describe("a nem kaphato lap", () => {
  it("a kezzel megadott helyettesitot es a gepi jeloltet ket kulon szakaszban mutatja", async () => {
    adat.listProducts.mockResolvedValue({
      response: {
        products: [termek("prod_a"), termek("prod_c"), termek("prod_b")],
      },
    })
    await rajzol(alap)

    expect(screen.getByTestId("nem-kaphato-cim")).toHaveTextContent(
      "Ez a termék már nem kapható",
    )
    expect(
      screen.getByText("Régi tápoldat már nem szerepel a kínálatunkban."),
    ).toBeInTheDocument()
    const helyette = screen.getByTestId("nem-kaphato-helyette")
    expect(within(helyette).getByRole("heading")).toHaveTextContent(
      "Ezeket találtuk helyette",
    )
    expect(
      within(helyette)
        .getAllByTestId("kartya")
        .map((k) => k.textContent),
    ).toEqual(["T prod_b", "T prod_a"])
    const hasonlo = screen.getByTestId("nem-kaphato-hasonlo")
    expect(within(hasonlo).getByRole("heading")).toHaveTextContent(
      "Hasonló termékek ugyanabból a kategóriából",
    )
    expect(
      within(hasonlo)
        .getAllByTestId("kartya")
        .map((k) => k.textContent),
    ).toEqual(["T prod_c"])
    expect(screen.queryByTestId("nem-kaphato-nincs")).toBeNull()
    expect(adat.listProducts.mock.calls[0][0].queryParams).toMatchObject({
      id: ["prod_b", "prod_a", "prod_c"],
    })
  })

  it("kezzel megadott kapcsolat nelkul a mondat all, a gepi jelolt kulon marad", async () => {
    adat.listProducts.mockResolvedValue({
      response: { products: [termek("prod_c")] },
    })
    await rajzol({ ...alap, helyette: [] })
    expect(screen.getByTestId("nem-kaphato-nincs")).toHaveTextContent(
      "Most nem találunk közvetlen helyettesítőt.",
    )
    expect(screen.queryByTestId("nem-kaphato-helyette")).toBeNull()
    expect(screen.getByTestId("nem-kaphato-hasonlo")).toBeInTheDocument()
  })

  it("jelolt nelkul a mondat all, es a termek SAJAT kategoriajabol legfeljebb negyet mutat (a sajat termeket kiszuri)", async () => {
    adat.listProducts.mockResolvedValue({
      response: {
        products: [
          termek("prod_regi"),
          termek("k1"),
          termek("k2"),
          termek("k3"),
          termek("k4"),
          termek("k5"),
        ],
      },
    })
    await rajzol({ ...alap, helyette: [], hasonlo: [] })
    expect(screen.getByTestId("nem-kaphato-nincs")).toBeInTheDocument()
    expect(screen.queryByTestId("nem-kaphato-hasonlo")).toBeNull()
    const lista = screen.getByTestId("nem-kaphato-kategoriabol")
    expect(
      within(lista)
        .getAllByTestId("kartya")
        .map((k) => k.textContent),
    ).toEqual(["T k1", "T k2", "T k3", "T k4"])
    expect(adat.listProducts).toHaveBeenCalledTimes(1)
    expect(adat.listProducts.mock.calls[0][0].queryParams).toMatchObject({
      category_id: ["pcat_1"],
      limit: 5,
    })
  })

  it("ha a lista a sajat termeket is visszaadja, a kiszures utan is negy marad; a lekerdezes hibaja nem dont a lapon", async () => {
    adat.listProducts.mockResolvedValue({
      response: {
        products: [
          termek("k1"),
          termek("prod_regi"),
          termek("k2"),
          termek("k3"),
          termek("k4"),
        ],
      },
    })
    await rajzol({ ...alap, helyette: [], hasonlo: [] })
    expect(
      within(screen.getByTestId("nem-kaphato-kategoriabol"))
        .getAllByTestId("kartya")
        .map((k) => k.textContent),
    ).toEqual(["T k1", "T k2", "T k3", "T k4"])
    cleanup()
    adat.listProducts.mockRejectedValue(new Error("hiba"))
    await rajzol({ ...alap, helyette: [], hasonlo: [] })
    expect(screen.getByTestId("nem-kaphato-nincs")).toBeInTheDocument()
    expect(screen.getByTestId("nem-kaphato-kereses")).toBeInTheDocument()
    expect(screen.queryByTestId("nem-kaphato-kategoriabol")).toBeNull()
  })

  it("kategoria nelkul nincs honnan: csak a mondat, es nem ker termeket", async () => {
    await rajzol({
      ...alap,
      helyette: [],
      hasonlo: [],
      termek: { ...alap.termek, kategoria: null },
    })
    expect(screen.getByTestId("nem-kaphato-nincs")).toBeInTheDocument()
    expect(screen.queryByTestId("nem-kaphato-kategoriabol")).toBeNull()
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  it("van kezi vagy gepi jelolt: a kategoria-tartalek nem fut (egy lekerdezes sem a kategoriara)", async () => {
    adat.listProducts.mockResolvedValue({
      response: { products: [termek("prod_c")] },
    })
    await rajzol({ ...alap, helyette: [] })
    expect(screen.queryByTestId("nem-kaphato-kategoriabol")).toBeNull()
    expect(adat.listProducts).toHaveBeenCalledTimes(1)
    expect(adat.listProducts.mock.calls[0][0].queryParams).not.toHaveProperty(
      "category_id",
    )
  })

  it("a kategoriahoz es a keresohoz vezet, kategoria nelkul csak a keresohoz", async () => {
    adat.listProducts.mockResolvedValue({ response: { products: [] } })
    await rajzol(alap)
    expect(screen.getByTestId("nem-kaphato-kategoria")).toHaveAttribute(
      "href",
      "/categories/tapoldatok",
    )
    expect(screen.getByTestId("nem-kaphato-kategoria")).toHaveTextContent(
      "Vissza a kategóriához: Tápoldatok",
    )
    expect(screen.getByTestId("nem-kaphato-kereses")).toHaveAttribute(
      "href",
      "/store",
    )
    cleanup()
    await rajzol({ ...alap, termek: { ...alap.termek, kategoria: null } })
    expect(screen.queryByTestId("nem-kaphato-kategoria")).toBeNull()
  })

  /*
    ELO ALLATNAL NINCS KATEGORIA-TARTALEK (Picasso 73117): a "Korallok" alatt nincs szukebb kategoria, a javaslat a legigenyesebb allatot is hozna. MI PIROSIT: ha elo allatnal a tartalek lekerdezese lefut; ha a "Kerdezz
    tolunk" sor es a telefonszam hianyzik; ha a nem elo termeknel (Tapoldatok) kimarad a tartalek; ha a WYSIWYG (a Korallok gyereke) nem elo allat; ha a kategoriafa lekerese elhasal es ettol az egesz lap bukik.
  */
  it("elo allatnal (Korallok, vagy a gyereke) nincs termek-javaslat, helyette a Kerdezz tolunk sor a telefonnal", async () => {
    for (const kategoria of [
      { id: "pcat_k", name: "Korallok", handle: "korallok" },
      { id: "pcat_w", name: "WYSIWYG", handle: "wysiwyg" },
    ]) {
      await rajzol({
        ...alap,
        helyette: [],
        hasonlo: [],
        termek: { ...alap.termek, kategoria },
      })
      expect(screen.queryByTestId("nem-kaphato-kategoriabol")).toBeNull()
      expect(adat.listProducts).not.toHaveBeenCalled()
      const sor = screen.getByTestId("nem-kaphato-kerdezz")
      expect(sor.textContent).toContain(
        "Kérdezz tőlünk: segítünk hasonlót találni.",
      )
      expect(within(sor).getByRole("link").getAttribute("href")).toBe(
        "tel:+36202676801",
      )
      expect(screen.getByTestId("nem-kaphato-kategoria")).toBeInTheDocument()
      cleanup()
    }
  })

  it("nem elo termeknel marad a tartalek, a cim megmondja, honnan; a Kerdezz tolunk sor nincs", async () => {
    adat.listProducts.mockResolvedValue({
      response: { products: [termek("k1")] },
    })
    await rajzol({ ...alap, helyette: [], hasonlo: [] })
    expect(
      within(screen.getByTestId("nem-kaphato-kategoriabol")).getByRole(
        "heading",
      ),
    ).toHaveTextContent("Hasonló termékek ebből a kategóriából: Tápoldatok")
    expect(screen.queryByTestId("nem-kaphato-kerdezz")).toBeNull()
  })

  it("ha a kategoriafa lekerese elhasal, a lap megvan, de a tartalek NEM fut (nem tudjuk eldonteni, elo allat-e): mondat, linkek, Kerdezz tolunk", async () => {
    adat.listCategories.mockImplementation(async () => {
      throw new Error("hiba")
    })
    adat.listProducts.mockResolvedValue({
      response: { products: [termek("k1")] },
    })
    await rajzol({ ...alap, helyette: [], hasonlo: [] })
    expect(screen.getByTestId("nem-kaphato-cim")).toBeInTheDocument()
    expect(screen.getByTestId("nem-kaphato-nincs")).toBeInTheDocument()
    expect(screen.getByTestId("nem-kaphato-kerdezz")).toBeInTheDocument()
    expect(screen.queryByTestId("nem-kaphato-kategoriabol")).toBeNull()
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  /*
    AZ A v2 NEZET A KAPCSOLO MOGOTT (Picasso 73094). MI PIROSIT: ha a kapcsolo nelkuli lap valtozna; ha az A v2 lap nem a fejlec oszlopaban all (1440 px, 64 px margo, nem 56); ha a cim nem a h1 szerep; ha a linkek ujra
    narancs-barnak; ha a javaslat nem a kozos kartya, vagy a kartya "Kosarba" gombot kapna.
  */
  it("without the switch: the old column, heading and the orange-brown links", async () => {
    adat.listProducts.mockResolvedValue({ response: { products: [] } })
    await rajzol(alap)
    expect(screen.getByTestId("nem-kaphato-lap").className).toContain(
      "bg-acr-shell",
    )
    expect(screen.getByTestId("nem-kaphato-cim").className).toContain(
      "text-acr-ink",
    )
    expect(screen.getByTestId("nem-kaphato-kategoria").className).toContain(
      "text-acr-heritage",
    )
  })

  it("with the switch: one 1440 column with the 64 px margin, the h1 role, the shared link, the shared card without a quick add", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    adat.listProducts.mockResolvedValue({
      response: {
        products: [termek("prod_a"), termek("prod_b"), termek("prod_c")],
      },
    })
    await rajzol(alap)
    const lap = screen.getByTestId("nem-kaphato-lap")
    expect(lap.className).toContain("bg-tk-bg")
    const oszlop = lap.firstElementChild!.className.split(" ")
    expect(oszlop).toContain("max-w-[1440px]")
    expect(oszlop).toContain("lg:px-16")
    expect(screen.getByTestId("nem-kaphato-cim").className).toContain("text-h1")
    const link = screen.getByTestId("nem-kaphato-kategoria").className
    expect(link).toContain("underline")
    expect(link).toContain("text-tk-ink")
    expect(link).not.toContain("acr-heritage")
    const kartyak = screen.getAllByTestId("a2-kartya")
    expect(kartyak.length).toBeGreaterThan(0)
    for (const k of kartyak) expect(k.getAttribute("data-gyors")).toBe("false")
  })
})
