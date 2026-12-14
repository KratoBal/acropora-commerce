import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  listCategories: vi.fn(),
  listProducts: vi.fn(),
}))
vi.mock("@lib/data/categories", () => ({ listCategories: adat.listCategories }))
vi.mock("@lib/data/products", () => ({ listProducts: adat.listProducts }))

import {
  CSEMPE_ALKATEGORIA_MAX,
  kategoriaCsempek,
} from "./kategoria-csempek.data"

const kat = (
  id: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  id,
  name: id.toUpperCase(),
  handle: id,
  parent_category_id: null,
  rank: 0,
  metadata: {},
  ...extra,
})
const gyerek = (id: string, extra: Record<string, unknown> = {}) => ({
  kategoria: kat(id, extra) as never,
  nev: `Nev ${id}`,
})

beforeEach(() => {
  adat.listCategories.mockReset().mockResolvedValue([])
  adat.listProducts
    .mockReset()
    .mockResolvedValue({ response: { products: [], count: 0 } })
})

/**
 * A CSEMPE ADATA (acrobot 72432: "kep: a StoreCategory kepe; ahol nincs, a kategoria elso termekkepe, generalt kep NEM"). MI PIROSIT: ha a kategoria sajat kepe helyett a termekfoto jonne; ha a
 * kep nelkuli kategoria kitalalt kepet kapna; ha az elso termek-foto nem az, amelyiknek VAN fotoja; ha a kategoria-kep veszelyes cime (`javascript:`) bejutna; ha a menubol kivett vagy handle
 * nelkuli alkategoria a ralepett listaba kerulne; ha a lista a rangsor szerint, legfeljebb nyolc elemmel nem allna; ha egy sikertelen termek-lekeres elbuktatna az oldalt.
 */
describe("kategoriaCsempek", () => {
  it("nothing asked for no children", async () => {
    expect(await kategoriaCsempek([], "hu")).toEqual([])
    expect(adat.listCategories).not.toHaveBeenCalled()
  })

  it("the category's own image wins and asks for no product", async () => {
    const [csempe] = await kategoriaCsempek(
      [gyerek("a", { metadata: { image_url: "https://x.test/a.jpg" } })],
      "hu",
    )
    expect(csempe).toMatchObject({
      id: "a",
      nev: "Nev a",
      href: "/categories/a",
      kep: "https://x.test/a.jpg",
    })
    expect(adat.listProducts).not.toHaveBeenCalled()
  })

  const termek = (
    id: string,
    ar: number,
    extra: Record<string, unknown> = {},
  ) => ({
    id,
    thumbnail: `https://x.test/${id}.jpg`,
    variants: [
      {
        manage_inventory: true,
        allow_backorder: false,
        inventory_quantity: 5,
        calculated_price: { calculated_amount: ar },
      },
    ],
    ...extra,
  })

  it("without an image: the most expensive PURCHASABLE product with a photo of the whole subtree (the device, not the accessory); none at all: no image", async () => {
    adat.listCategories.mockResolvedValue([
      kat("a"),
      kat("a1", { parent_category_id: "a" }),
    ])
    adat.listProducts.mockResolvedValueOnce({
      response: {
        products: [
          termek("olcso", 1000),
          termek("kifogyott", 90000, {
            variants: [
              {
                manage_inventory: true,
                allow_backorder: false,
                inventory_quantity: 0,
                calculated_price: { calculated_amount: 90000 },
              },
            ],
          }),
          termek("fotonelkul", 80000, { thumbnail: null }),
          termek("keszulek", 50000),
        ],
        count: 4,
      },
    })
    const [csempe] = await kategoriaCsempek([gyerek("a")], "hu")
    expect(csempe!.kep).toBe("https://x.test/keszulek.jpg")
    expect(
      (
        adat.listProducts.mock.calls[0]![0] as {
          queryParams: { category_id: string[] }
        }
      ).queryParams.category_id.sort(),
    ).toEqual(["a", "a1"])
    const [nincs] = await kategoriaCsempek([gyerek("b")], "hu")
    expect(nincs!.kep).toBeNull()
  })

  it("siblings never repeat a photo: what an earlier tile took, the next one skips to its next candidate; an own image counts as taken too", async () => {
    adat.listProducts
      .mockResolvedValueOnce({
        response: {
          products: [termek("kozos", 9000), termek("masodik", 100)],
          count: 2,
        },
      })
      .mockResolvedValueOnce({
        response: {
          products: [termek("kozos", 9000), termek("harmadik", 50)],
          count: 2,
        },
      })
    const csempek = await kategoriaCsempek([gyerek("a"), gyerek("b")], "hu")
    expect(csempek.map((c) => c.kep)).toEqual([
      "https://x.test/kozos.jpg",
      "https://x.test/harmadik.jpg",
    ])
    adat.listProducts.mockReset().mockResolvedValue({
      response: { products: [termek("kozos", 9000)], count: 1 },
    })
    const sajat = await kategoriaCsempek(
      [
        gyerek("a", { metadata: { image_url: "https://x.test/kozos.jpg" } }),
        gyerek("b"),
      ],
      "hu",
    )
    expect(sajat.map((c) => c.kep)).toEqual(["https://x.test/kozos.jpg", null])
  })

  it("an unsafe category image address is dropped (the product photo steps in), a failing product request leaves the tile without an image", async () => {
    adat.listProducts.mockResolvedValueOnce({
      response: {
        products: [termek("p", 1000)],
        count: 1,
      },
    })
    const [biztonsagos] = await kategoriaCsempek(
      [gyerek("a", { metadata: { image_url: "javascript:alert(1)" } })],
      "hu",
    )
    expect(biztonsagos!.kep).toBe("https://x.test/p.jpg")
    adat.listProducts.mockRejectedValueOnce(new Error("halozat"))
    const [hibas] = await kategoriaCsempek([gyerek("b")], "hu")
    expect(hibas!.kep).toBeNull()
  })

  it("the hover list: the direct subcategories visible in the menu, with a handle, by rank, at most eight", async () => {
    adat.listCategories.mockResolvedValue([
      kat("a"),
      kat("x2", { parent_category_id: "a", rank: 2, name: "Masodik" }),
      kat("x1", { parent_category_id: "a", rank: 1, name: "Elso" }),
      kat("rejtett", {
        parent_category_id: "a",
        metadata: { show_in_menu: false },
      }),
      kat("handlenelkuli", { parent_category_id: "a", handle: null }),
      kat("masik", { parent_category_id: "z" }),
      kat("unoka", { parent_category_id: "x1" }),
    ])
    const [csempe] = await kategoriaCsempek([gyerek("a")], "hu")
    expect(csempe!.alkategoriak).toEqual([
      { id: "x1", nev: "Elso", href: "/categories/x1" },
      { id: "x2", nev: "Masodik", href: "/categories/x2" },
    ])
    adat.listCategories.mockResolvedValue([
      kat("a"),
      ...Array.from({ length: 12 }, (_, i) =>
        kat(`k${i}`, { parent_category_id: "a", rank: i }),
      ),
    ])
    const [sok] = await kategoriaCsempek([gyerek("a")], "hu")
    expect(sok!.alkategoriak).toHaveLength(CSEMPE_ALKATEGORIA_MAX)
  })

  it("a failing category list leaves tiles without a hover list, not a broken page", async () => {
    adat.listCategories.mockRejectedValue(new Error("halozat"))
    const [csempe] = await kategoriaCsempek([gyerek("a")], "hu")
    expect(csempe!.alkategoriak).toEqual([])
  })
})
