import { afterEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  markaHandleAlapjan: vi.fn(),
  getCollectionByHandle: vi.fn(),
  markaCsempek: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND")
  }),
}))
vi.mock("@lib/data/brands", () => ({
  markaHandleAlapjan: mocks.markaHandleAlapjan,
}))
vi.mock("@lib/data/collections", () => ({
  getCollectionByHandle: mocks.getCollectionByHandle,
}))
vi.mock("@lib/data/products", () => ({ listProducts: vi.fn() }))
vi.mock("@lib/i18n/vevoi-forditas", () => ({
  vevoiForditas: async () => (kulcs: string) => kulcs,
}))
vi.mock("@modules/marka/sablon/adat", () => ({
  markaCsempek: mocks.markaCsempek,
}))
vi.mock("next/navigation", () => ({ notFound: mocks.notFound }))
vi.mock("@modules/collections/templates", () => ({
  default: () => null,
}))

import { listProducts } from "@lib/data/products"

import { markaLapTorzs } from "./marka-lap-torzs"

afterEach(() => vi.clearAllMocks())

const params = { handle: "aquamedic", countryCode: "hu" }

/**
 * A MARKAOLDAL GYUJTEMENYE (2026-10-30, teszt kirakat). MI PIROSIT: ha a
 * markaoldal ismet a marka handle-jen keresi a gyujtemenyt (az `aquamedic`
 * marka gyujtemenye `aqua-medic` handle-t visel, a lap 404 lett); ha a regi
 * gyujtemeny-ut (`/collections/{handle}`) is a marka-modulon at keres.
 */
describe("a markaoldal gyűjteménye", () => {
  it("a marka-modul gyűjtemény-handle-jén keres, nem a marka handle-jén", async () => {
    mocks.markaHandleAlapjan.mockResolvedValue({
      handle: "aquamedic",
      collection_handle: "aqua-medic",
    })
    mocks.getCollectionByHandle.mockResolvedValue({ id: "pcol_1" })
    await markaLapTorzs(params, {}, true)
    expect(mocks.getCollectionByHandle).toHaveBeenCalledWith("aqua-medic")
  })

  it("párosítás nélkül (nincs mező vagy null) a marka handle-jén keres", async () => {
    mocks.getCollectionByHandle.mockResolvedValue({ id: "pcol_1" })
    mocks.markaHandleAlapjan.mockResolvedValueOnce({ handle: "aquamedic" })
    await markaLapTorzs(params, {}, true)
    mocks.markaHandleAlapjan.mockResolvedValueOnce({
      handle: "aquamedic",
      collection_handle: null,
    })
    await markaLapTorzs(params, {}, true)
    mocks.markaHandleAlapjan.mockResolvedValueOnce(null)
    await markaLapTorzs(params, {}, true)
    expect(mocks.getCollectionByHandle.mock.calls).toEqual([
      ["aquamedic"],
      ["aquamedic"],
      ["aquamedic"],
    ])
  })

  it("a regi gyűjtemény-út a handle-t gyűjteményként veszi, a márkát nem kérdezi", async () => {
    mocks.getCollectionByHandle.mockResolvedValue({ id: "pcol_1" })
    await markaLapTorzs({ handle: "aqua-medic", countryCode: "hu" }, {})
    expect(mocks.markaHandleAlapjan).not.toHaveBeenCalled()
    expect(mocks.getCollectionByHandle).toHaveBeenCalledWith("aqua-medic")
  })

  it("ha a gyűjtemény így sem létezik, 404", async () => {
    mocks.markaHandleAlapjan.mockResolvedValue({
      handle: "aquamedic",
      collection_handle: "nincs-ilyen",
    })
    mocks.getCollectionByHandle.mockResolvedValue(null)
    await expect(markaLapTorzs(params, {}, true)).rejects.toThrow(
      "NEXT_NOT_FOUND",
    )
  })
})

/**
 * A MARKAOLDAL KATEGORIA-SZURO (card 15b5ad54, a chipek). MI PIROSIT: ha a `?kategoria=` nem jut el a listaig (a chip kiemelt, de a lista teljes); ha egy KITALALT handle szur (csak a marka csempe-kategoriai lehetnek);
 * ha egy tomb-ertek (`?kategoria=a&kategoria=b`) szurne.
 */
describe("a markaoldal kategória-szűrője", () => {
  const sablonosMarka = {
    handle: "aquamedic",
    accent_color: "#6b2f8f",
    collection_handle: null,
  }
  const csempek = [
    {
      id: "c1",
      nev: "Nyomelemek",
      handle: "nyomelemek",
      href: "x",
      kep: null,
      alkategoriak: [],
    },
    {
      id: "c2",
      nev: "Só",
      handle: "so",
      href: "y",
      kep: null,
      alkategoriak: [],
    },
  ]
  const lista = async (
    keres: Record<string, string | string[] | undefined>,
  ) => {
    mocks.markaHandleAlapjan.mockResolvedValue(sablonosMarka)
    mocks.getCollectionByHandle.mockResolvedValue({ id: "pcol_1" })
    mocks.markaCsempek.mockResolvedValue(csempek)
    // the returned tree is not rendered: its props are what the page hands on
    // a fa egy töredék: [a morzsa JSON-LD-je, a sablon]
    const elem = (await markaLapTorzs(params, keres, true)) as unknown as {
      props: {
        children: [
          unknown,
          {
            props: {
              aktivKategoria?: string | null
              termekDb?: number | null
              children: {
                props: { kategoriaId?: string; kategoriaHandle?: string }
              }
            }
          },
        ]
      }
    }
    const sablon = elem.props.children[1].props
    return { sablon, lista: sablon.children.props }
  }

  it("a marka egyik csempe-kategoriája szűr: a lista megkapja az azonosítót, a chip kiemelt", async () => {
    const { sablon, lista: l } = await lista({ kategoria: "nyomelemek" })
    expect(l.kategoriaId).toBe("c1")
    expect(l.kategoriaHandle).toBe("nyomelemek")
    expect(sablon.aktivKategoria).toBe("nyomelemek")
  })

  it("egy kitalált handle vagy egy tömb nem szűr: a teljes lista, nincs kiemelt chip", async () => {
    for (const keres of [
      { kategoria: "nem-letezo" },
      { kategoria: ["so", "nyomelemek"] },
      {},
    ]) {
      const { sablon, lista: l } = await lista(keres)
      expect(l.kategoriaId).toBeUndefined()
      expect(sablon.aktivKategoria).toBeNull()
    }
  })
  /*
    A MARKA TENYEINEK ELO TERMEKSZAMA (K22, 2026-12-21). MI PIROSIT: ha a sablon nem kapja meg a gyujtemeny ELO darabszamat (a begepelt "139 termék" marad a
    valos 138 mellett); ha a darabszamot nem a marka gyujtemenyere kerdezi; ha egy elbukott vagy ures valasz leallitja az oldalt a begepelt szoveg helyett.
  */
  it("the template gets the live count of the brand's collection; a failed or empty answer leaves it null, the page still renders", async () => {
    vi.mocked(listProducts).mockResolvedValue({
      response: { count: 77 },
    } as never)
    const elo = await lista({})
    expect(elo.sablon.termekDb).toBe(77)
    expect(vi.mocked(listProducts)).toHaveBeenCalledWith(
      expect.objectContaining({
        queryParams: expect.objectContaining({ collection_id: ["pcol_1"] }),
      }),
    )
    vi.mocked(listProducts).mockRejectedValue(new Error("Medusa nem valaszol"))
    expect((await lista({})).sablon.termekDb).toBeNull()
    vi.mocked(listProducts).mockResolvedValue(undefined as never)
    expect((await lista({})).sablon.termekDb).toBeNull()
  })
})

/**
 * A MARKAOLDAL MORZSAMENUJENEK JSON-LD-JE (nautilus audit S14, 2026-12-16). MI PIROSIT: ha a markaoldalon nincs BreadcrumbList; ha a ket elem
 * nem azonos a lapon latszo "Markak / <nev>" sorral (a sablonos oldalon a marka neve, a sablon nelkulin a gyujtemeny cime); ha az elso elem nem a
 * markalistara mutat; ha a regi gyujtemeny-ut (`/collections/{handle}`) is kap egyet.
 */
describe("a markaoldal morzsamenu JSON-LD-je", () => {
  type Elem = { props?: { adat?: unknown; children?: unknown } }
  const keres = (csomo: unknown): unknown[] => {
    const talalat: unknown[] = []
    const jar = (x: unknown) => {
      if (Array.isArray(x)) return x.forEach(jar)
      const e = x as Elem | null
      if (!e || typeof e !== "object" || !e.props) return
      if ("adat" in e.props) talalat.push(e.props.adat)
      jar(e.props.children)
    }
    jar(csomo)
    return talalat
  }
  const morzsak = (csomo: unknown) =>
    keres(csomo).filter(
      (a) => (a as { "@type"?: string } | null)?.["@type"] === "BreadcrumbList",
    )
  const nevek = (adat: unknown) =>
    (
      adat as { itemListElement: { name: string; item?: string }[] }
    ).itemListElement.map((i) => [i.name, i.item ?? null])

  it("sablonos oldalon a marka neve az utolso elem, az elso a markalista", async () => {
    mocks.markaHandleAlapjan.mockResolvedValue({
      handle: "aquamedic",
      name: "Aqua Medic",
      accent_color: "#6b2f8f",
      collection_handle: null,
    })
    mocks.getCollectionByHandle.mockResolvedValue({
      id: "pcol_1",
      title: "Aqua Medic gyűjtemény",
    })
    mocks.markaCsempek.mockResolvedValue([])
    const lista = morzsak(await markaLapTorzs(params, {}, true))
    expect(lista).toHaveLength(1)
    const sorok = nevek(lista[0])
    expect(sorok[0]![0]).toBe("category.brands")
    expect(String(sorok[0]![1])).toMatch(/\/hu\/marka$/)
    expect(sorok[1]).toEqual(["Aqua Medic", null])
  })

  it("sablon nelkul a gyujtemeny cime az utolso elem", async () => {
    mocks.markaHandleAlapjan.mockResolvedValue({
      handle: "aquamedic",
      name: "Aqua Medic",
      collection_handle: null,
    })
    mocks.getCollectionByHandle.mockResolvedValue({
      id: "pcol_1",
      title: "Aqua Medic gyűjtemény",
    })
    const lista = morzsak(await markaLapTorzs(params, {}, true))
    expect(nevek(lista[0])[1]).toEqual(["Aqua Medic gyűjtemény", null])
  })

  it("a regi gyujtemeny-uton nincs", async () => {
    mocks.getCollectionByHandle.mockResolvedValue({ id: "pcol_1", title: "X" })
    const lista = keres(
      await markaLapTorzs({ handle: "aqua-medic", countryCode: "hu" }, {}),
    )
    expect(lista.filter(Boolean)).toHaveLength(0)
  })

  /*
    A MARKA `Brand` ELEME (K22, 2026-12-21; acrobot 77119). MI PIROSIT: ha a gyarto weboldala nem kerul a markaoldal strukturalt adataba sameAs-kent; ha a Brand
    `url`-je nem a bolt sajat markaoldala; ha weboldal nelkul (vagy nem https cimmel) is kiirodik egy ures Brand; ha a regi gyujtemeny-uton megjelenik.
  */
  const brand = (csomo: unknown) =>
    keres(csomo).filter(
      (a) => (a as { "@type"?: string } | null)?.["@type"] === "Brand",
    ) as { name: string; url: string; sameAs: string[] }[]

  it("a Brand elem a bolt markaoldalat adja url-kent, a gyarto weboldalat sameAs-kent (sablonos es sablon nelkuli oldalon is)", async () => {
    mocks.getCollectionByHandle.mockResolvedValue({ id: "pcol_1", title: "G" })
    mocks.markaCsempek.mockResolvedValue([])
    for (const marka of [
      { handle: "aquamedic", name: "Aqua Medic", accent_color: "#6b2f8f" },
      { handle: "aquamedic", name: "Aqua Medic" },
    ]) {
      mocks.markaHandleAlapjan.mockResolvedValue({
        ...marka,
        website_url: "https://www.aqua-medic.de/en/",
        collection_handle: null,
      })
      const talalat = brand(await markaLapTorzs(params, {}, true))
      expect(talalat).toHaveLength(1)
      expect(talalat[0]!.url).toMatch(/\/hu\/marka\/aquamedic$/)
      expect(talalat[0]!.sameAs).toEqual(["https://www.aqua-medic.de/en/"])
    }
  })

  it("weboldal nelkul, nem https cimmel, vagy a regi gyujtemeny-uton nincs Brand elem", async () => {
    mocks.getCollectionByHandle.mockResolvedValue({ id: "pcol_1", title: "G" })
    for (const website_url of [
      null,
      "",
      "http://aqua-medic.de",
      "javascript:alert(1)",
      "https://x y.de",
    ]) {
      mocks.markaHandleAlapjan.mockResolvedValue({
        handle: "aquamedic",
        name: "Aqua Medic",
        website_url,
        collection_handle: null,
      })
      expect(
        brand(await markaLapTorzs(params, {}, true)),
        String(website_url),
      ).toHaveLength(0)
    }
    mocks.markaHandleAlapjan.mockResolvedValue({
      handle: "aquamedic",
      name: "Aqua Medic",
      website_url: "https://www.aqua-medic.de/en/",
    })
    expect(
      brand(
        await markaLapTorzs({ handle: "aqua-medic", countryCode: "hu" }, {}),
      ),
    ).toHaveLength(0)
  })
})
