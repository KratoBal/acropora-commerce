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
    const elem = (await markaLapTorzs(params, keres, true)) as unknown as {
      props: {
        aktivKategoria?: string | null
        children: { props: { kategoriaId?: string; kategoriaHandle?: string } }
      }
    }
    return { sablon: elem.props, lista: elem.props.children.props }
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
})
