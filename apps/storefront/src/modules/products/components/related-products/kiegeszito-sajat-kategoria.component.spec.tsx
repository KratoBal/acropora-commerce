import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
const data = vi.hoisted(() => ({ listProducts: vi.fn() }))
vi.mock("@lib/data/products", () => data)
// a kapcsolodo kartyak (A v2 `a2` valtozat) kliens-gombja a termeklap `addToCart` muveletet hivja: itt nem fut, de az importja a `server-only` csomagot huzna be
vi.mock("@lib/data/cart", () => ({ addToCart: vi.fn() }))
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})
vi.mock("@modules/layout/components/kosar-allapot/kosar-esemeny", () => ({
  kosarValtozott: vi.fn(),
}))
vi.mock("@lib/data/regions", () => ({
  getRegion: vi.fn(async () => ({ id: "reg_1" })),
}))

import RelatedProducts from "./index"

/**
 * A KIEGESZITO DOBOZ NEM MUTAT A TERMEK SAJAT LEGMELYEBB KATEGORIAJABOL (Balazs, 2026-12-10 10:15 UTC).
 *
 * MI PIROSIT: ha a sajat kategoriabeli kiegeszito megjelenik; ha a szures a lekerdezes ELSO tizenketto azonositojara szorul (egy hosszu lista, aminek az eleje csupa
 * sajat kategoriabeli, ures dobozt adna, a kesobbi valodi tartozekok mellett); ha a lekerdezes nem kapja a kategoriakat (a szuresnek nincs mibol dolgoznia); ha az
 * a doboz, amiben MINDEN tag sajat kategoriabeli, ures keretet rajzol; ha a hasonlo lista (vagy a sajatKategoriaId nelkuli hivas) valtozik; ha a lista a
 * szures utan a hatar (12) ALATT marad, miutan lett volna tartozek.
 */
const termek = (id: string, kategoriak: string[]) => ({
  id,
  handle: `h-${id}`,
  title: `«${id}»`,
  thumbnail: null,
  categories: kategoriak.map((k) => ({ id: k })),
  variants: [
    {
      id: `v-${id}`,
      calculated_price: {
        calculated_amount: 1000,
        original_amount: 1000,
        currency_code: "huf",
        calculated_price: { price_list_type: "default" },
      },
    },
  ],
})
const SAJAT = "pcat_sajat"
const MAS = "pcat_mas"
const valasz = (db: ReturnType<typeof termek>[]) => ({
  response: { products: db, count: db.length },
  nextPage: null,
})
const termekMeta = (kulcs: string, azonositok: string[]) =>
  ({
    id: "own",
    title: "Saját",
    metadata: { [kulcs]: azonositok.join(",") },
  }) as never
const mutatott = () =>
  screen.queryAllByTestId("kapcsolat-kartya").map((k) => k.textContent ?? "")

describe("a kiegészítő doboz a termék saját kategóriáját kihagyja", () => {
  beforeEach(() => data.listProducts.mockReset())
  afterEach(cleanup)

  it("a saját kategóriabeli tag kimarad, a többi sorrendben marad, és a lekérdezés kapja a kategóriákat", async () => {
    data.listProducts.mockResolvedValue(
      valasz([
        termek("c", [MAS]),
        termek("b", [SAJAT]),
        termek("a", [MAS, "pcat_harmadik"]),
      ]),
    )
    render(
      await RelatedProducts({
        product: termekMeta("unas_accessory_ids", ["a", "b", "c"]),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "kiegeszito",
        sajatKategoriaId: SAJAT,
      }),
    )
    const lekerdezes = data.listProducts.mock.calls[0]![0].queryParams
    expect(lekerdezes.id).toEqual(["a", "b", "c"])
    expect(lekerdezes.fields).toContain("*categories")
    const lista = mutatott()
    expect(lista).toHaveLength(2)
    expect(lista[0]).toContain("«a»")
    expect(lista[1]).toContain("«c»")
    expect(lista.join("|")).not.toContain("«b»")
  })

  it("egy hosszú lista, aminek az első tizenkettője csupa saját kategóriabeli: a későbbi tartozékok megjelennek", async () => {
    const azonositok = Array.from({ length: 30 }, (_, i) => `k${i + 1}`)
    data.listProducts.mockResolvedValue(
      valasz(azonositok.map((id, i) => termek(id, [i < 20 ? SAJAT : MAS]))),
    )
    render(
      await RelatedProducts({
        product: termekMeta("unas_accessory_ids", azonositok),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "kiegeszito",
        sajatKategoriaId: SAJAT,
      }),
    )
    // a régi olvasás az első 12-t kérte volna: itt mind a 30 azonosító megy, és a 21-30. (tíz darab) marad
    expect(data.listProducts.mock.calls[0]![0].queryParams.id).toHaveLength(30)
    const lista = mutatott()
    expect(lista).toHaveLength(10)
    expect(lista[0]).toContain("«k21»")
    expect(lista[9]).toContain("«k30»")
  })

  it("a szűrés után is a határig (12) töltődik, ha van elég tartozék", async () => {
    const azonositok = Array.from({ length: 40 }, (_, i) => `k${i + 1}`)
    data.listProducts.mockResolvedValue(
      valasz(
        azonositok.map((id, i) => termek(id, [i % 2 === 0 ? SAJAT : MAS])),
      ),
    )
    render(
      await RelatedProducts({
        product: termekMeta("unas_accessory_ids", azonositok),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "kiegeszito",
        sajatKategoriaId: SAJAT,
      }),
    )
    expect(mutatott()).toHaveLength(12)
  })

  it("ha MINDEN tag a saját kategóriában áll: a doboz nem jelenik meg", async () => {
    data.listProducts.mockResolvedValue(
      valasz([termek("a", [SAJAT]), termek("b", [SAJAT])]),
    )
    const { container } = render(
      await RelatedProducts({
        product: termekMeta("unas_accessory_ids", ["a", "b"]),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "kiegeszito",
        sajatKategoriaId: SAJAT,
      }),
    )
    expect(container.firstChild).toBeNull()
  })

  it("sajatKategoriaId nélkül a régi: az első 12 azonosító, kategória-szűrés nélkül, az alap mezőkkel", async () => {
    const azonositok = Array.from({ length: 30 }, (_, i) => `k${i + 1}`)
    data.listProducts.mockResolvedValue(
      valasz(azonositok.slice(0, 12).map((id) => termek(id, [SAJAT]))),
    )
    render(
      await RelatedProducts({
        product: termekMeta("unas_accessory_ids", azonositok),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "kiegeszito",
      }),
    )
    const lekerdezes = data.listProducts.mock.calls[0]![0].queryParams
    expect(lekerdezes.id).toHaveLength(12)
    expect(lekerdezes.fields).toBeUndefined()
    expect(mutatott()).toHaveLength(12)
  })

  it("a hasonló lista nem olvassa a sajatKategoriaId-t", async () => {
    data.listProducts.mockResolvedValue(
      valasz([termek("a", [SAJAT]), termek("b", [SAJAT])]),
    )
    render(
      await RelatedProducts({
        product: termekMeta("unas_similar_ids", ["a", "b"]),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "hasonlo",
        sajatKategoriaId: SAJAT,
      }),
    )
    expect(
      data.listProducts.mock.calls[0]![0].queryParams.fields,
    ).toBeUndefined()
    expect(mutatott()).toHaveLength(2)
  })

  it("a kategória nélküli válasz-elem megmarad (nincs mit kizárni belőle)", async () => {
    data.listProducts.mockResolvedValue(
      valasz([{ ...termek("a", []), categories: undefined } as never]),
    )
    render(
      await RelatedProducts({
        product: termekMeta("unas_accessory_ids", ["a"]),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "kiegeszito",
        sajatKategoriaId: SAJAT,
      }),
    )
    expect(mutatott()).toHaveLength(1)
  })
})
