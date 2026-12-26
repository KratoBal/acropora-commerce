import { beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({
  listCategories: vi.fn(),
  katalogusSzerkezet: vi.fn(),
}))
vi.mock("@lib/data/categories", () => ({ listCategories: adat.listCategories }))
vi.mock("@lib/szerver/katalogus-szerkezet", () => ({
  katalogusSzerkezet: adat.katalogusSzerkezet,
}))

import { szerkezetEpit } from "@lib/util/katalogus-szerkezet"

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
  adat.katalogusSzerkezet.mockReset().mockResolvedValue(szerkezetEpit([]))
})

/**
 * A CSEMPE ADATA (acrobot 72432: "kep: a StoreCategory kepe; ahol nincs, a kategoria elso termekkepe, generalt kep NEM"). MI PIROSIT: ha a kategoria sajat kepe helyett a termekfoto jonne; ha a
 * kep nelkuli kategoria kitalalt kepet kapna; ha az elso termek-foto nem az, amelyiknek VAN fotoja; ha a kategoria-kep veszelyes cime (`javascript:`) bejutna; ha a menubol kivett vagy handle
 * nelkuli alkategoria a ralepett listaba kerulne; ha a lista a rangsor szerint, legfeljebb nyolc elemmel nem allna; ha egy sikertelen termek-lekeres elbuktatna az oldalt.
 */
describe("kategoriaCsempek", () => {
  it("nothing asked for no children", async () => {
    expect(await kategoriaCsempek([])).toEqual([])
    expect(adat.listCategories).not.toHaveBeenCalled()
  })

  it("leaves the given ids out of a tile's subcategory list (the all-categories page's empty ones)", async () => {
    adat.listCategories.mockResolvedValue([
      kat("a"),
      kat("tele", { parent_category_id: "a" }),
      kat("ures", { parent_category_id: "a" }),
    ])
    const [csempe] = await kategoriaCsempek([gyerek("a")], new Set(["ures"]))
    expect(csempe!.alkategoriak.map((k) => k.id)).toEqual(["tele"])
    const [minden] = await kategoriaCsempek([gyerek("a")])
    expect(minden!.alkategoriak.map((k) => k.id)).toEqual(["tele", "ures"])
  })

  it("the category's own image wins and asks for no product", async () => {
    const [csempe] = await kategoriaCsempek([
      gyerek("a", { metadata: { image_url: "https://x.test/a.jpg" } }),
    ])
    expect(csempe).toMatchObject({
      id: "a",
      nev: "Nev a",
      href: "/categories/a",
      kep: "https://x.test/a.jpg",
    })
    expect(adat.katalogusSzerkezet).not.toHaveBeenCalled()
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
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit([
        termek("olcso", 1000, { categories: [{ id: "a" }] }),
        termek("kifogyott", 90000, {
          categories: [{ id: "a" }],
          variants: [
            {
              manage_inventory: true,
              allow_backorder: false,
              inventory_quantity: 0,
              calculated_price: { calculated_amount: 90000 },
            },
          ],
        }),
        termek("fotonelkul", 80000, {
          thumbnail: null,
          categories: [{ id: "a" }],
        }),
        // in the SUBcategory only
        termek("keszulek", 50000, { categories: [{ id: "a1" }] }),
      ]),
    )
    const [csempe] = await kategoriaCsempek([gyerek("a")])
    expect(csempe!.kep).toBe("https://x.test/keszulek.jpg")
    const [nincs] = await kategoriaCsempek([gyerek("b")])
    expect(nincs!.kep).toBeNull()
  })

  it("siblings never repeat a photo: what an earlier tile took, the next one skips to its next candidate; an own image counts as taken too", async () => {
    const mindketto = { categories: [{ id: "a" }, { id: "b" }] }
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit([
        termek("kozos", 9000, mindketto),
        termek("masodik", 100, { categories: [{ id: "a" }] }),
        termek("harmadik", 50, { categories: [{ id: "b" }] }),
      ]),
    )
    const csempek = await kategoriaCsempek([gyerek("a"), gyerek("b")])
    expect(csempek.map((c) => c.kep)).toEqual([
      "https://x.test/kozos.jpg",
      "https://x.test/harmadik.jpg",
    ])
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit([termek("kozos", 9000, mindketto)]),
    )
    const sajat = await kategoriaCsempek([
      gyerek("a", { metadata: { image_url: "https://x.test/kozos.jpg" } }),
      gyerek("b"),
    ])
    expect(sajat.map((c) => c.kep)).toEqual(["https://x.test/kozos.jpg", null])
  })

  it("an unsafe category image address is dropped (the product photo steps in), an unreadable catalogue structure leaves the tile without an image", async () => {
    adat.katalogusSzerkezet.mockResolvedValue(
      szerkezetEpit([termek("p", 1000, { categories: [{ id: "a" }] })]),
    )
    const [biztonsagos] = await kategoriaCsempek([
      gyerek("a", { metadata: { image_url: "javascript:alert(1)" } }),
    ])
    expect(biztonsagos!.kep).toBe("https://x.test/p.jpg")
    adat.katalogusSzerkezet.mockRejectedValue(new Error("halozat"))
    const [hibas] = await kategoriaCsempek([gyerek("b")])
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
    const [csempe] = await kategoriaCsempek([gyerek("a")])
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
    const [sok] = await kategoriaCsempek([gyerek("a")])
    expect(sok!.alkategoriak).toHaveLength(CSEMPE_ALKATEGORIA_MAX)
  })

  it("a failing category list leaves tiles without a hover list, not a broken page", async () => {
    adat.listCategories.mockRejectedValue(new Error("halozat"))
    const [csempe] = await kategoriaCsempek([gyerek("a")])
    expect(csempe!.alkategoriak).toEqual([])
  })
})
