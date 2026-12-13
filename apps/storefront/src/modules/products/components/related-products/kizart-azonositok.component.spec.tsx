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
 * A KET LISTA NEM FED AT (a teszt kirakat QA-ja, 2026-12-10): a "Hasonlo termekek" lista nem ismetli, ami az "Ami meg kellhet hozza" dobozban all.
 *
 * MI PIROSIT: ha a masik dobozban allo termek a hasonlo listaban is megjelenik (gondozott es kategoria-tartalek agon is); ha a gondozott
 * lista a kizart azonositokat is lekerdezi; ha a kategoria-tartalek a kizartak miatt a hataron ALUL marad (a lekerdezes nem kert tobbet);
 * ha a kizaras nelkuli hivas (az eladott-lap, a regi hivok) valtozik; ha egy gondozott lista, aminek MINDEN tagja a masik dobozban all,
 * ures dobozt vagy a kategoria-tartalekot rajzol; ha a kiegeszito lista is kapna kizarast.
 */
const termek = (id: string) => ({
  id,
  handle: `h-${id}`,
  title: `«${id}»`,
  thumbnail: null,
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
const valasz = (ids: string[]) => ({
  response: { products: ids.map(termek), count: ids.length },
  nextPage: null,
})
const sajat = (metadata: Record<string, unknown> = {}) =>
  ({ id: "own", title: "Saját", metadata }) as never
const mutatott = () =>
  screen.queryAllByTestId("kapcsolat-kartya").map((k) => k.textContent ?? "")

describe("a hasonló lista a kiegészítő dobozt nem ismétli", () => {
  beforeEach(() => data.listProducts.mockReset())
  afterEach(cleanup)

  it("gondozott lista: a kizárt azonosító nincs a lekérdezésben és a dobozban sem, a sorrend marad", async () => {
    data.listProducts.mockResolvedValue(valasz(["c", "a"]))
    render(
      await RelatedProducts({
        product: sajat({ unas_similar_ids: "a,b,c" }),
        countryCode: "hu",
        valtozat: "1b",
        kizarAzonositok: ["b"],
      }),
    )
    expect(data.listProducts.mock.calls[0]![0].queryParams).toMatchObject({
      id: ["a", "c"],
      limit: 2,
    })
    const lista = mutatott()
    expect(lista).toHaveLength(2)
    expect(lista[0]).toContain("«a»")
    expect(lista[1]).toContain("«c»")
    expect(lista.join("|")).not.toContain("«b»")
  })

  it("kategória-tartalék: a kizártak és a saját termék kimaradnak, és a lista a határig (12) töltődik", async () => {
    const ids = [
      "own",
      "x",
      "y",
      ...Array.from({ length: 12 }, (_, i) => `k${i + 1}`),
    ]
    data.listProducts.mockResolvedValue(valasz(ids))
    render(
      await RelatedProducts({
        product: sajat(),
        countryCode: "hu",
        valtozat: "1b",
        tartalekKategoriaId: "pcat_1",
        kizarAzonositok: ["x", "y"],
      }),
    )
    // 12 + a saját termék (1) + a kizártak (2): különben a kizárás a határ ALÁ vinné a listát
    expect(data.listProducts.mock.calls[0]![0].queryParams).toMatchObject({
      category_id: ["pcat_1"],
      limit: 15,
    })
    const lista = mutatott()
    expect(lista).toHaveLength(12)
    expect(lista.join("|")).not.toMatch(/«(own|x|y)»/)
  })

  it("kizárás nélkül minden a régi: a lekérdezés határa 13, a lista 12 (a saját termék kiszűrése után)", async () => {
    data.listProducts.mockResolvedValue(
      valasz(["own", ...Array.from({ length: 12 }, (_, i) => `k${i + 1}`)]),
    )
    render(
      await RelatedProducts({
        product: sajat(),
        countryCode: "hu",
        valtozat: "1b",
        tartalekKategoriaId: "pcat_1",
      }),
    )
    expect(data.listProducts.mock.calls[0]![0].queryParams.limit).toBe(13)
    expect(mutatott()).toHaveLength(12)
  })

  it("a gondozott lista MINDEN tagja a másik dobozban áll: nincs doboz, nincs lekérdezés, és a kategória-tartalék sem lép be", async () => {
    const { container } = render(
      await RelatedProducts({
        product: sajat({ unas_similar_ids: "a,b" }),
        countryCode: "hu",
        valtozat: "1b",
        tartalekKategoriaId: "pcat_1",
        kizarAzonositok: ["a", "b"],
      }),
    )
    expect(container.firstChild).toBeNull()
    expect(data.listProducts).not.toHaveBeenCalled()
  })

  it("a kiegészítő lista nem kap kizárást (a kizárás csak a hasonló listára szól)", async () => {
    data.listProducts.mockResolvedValue(valasz(["a", "b"]))
    render(
      await RelatedProducts({
        product: sajat({ unas_accessory_ids: "a,b" }),
        countryCode: "hu",
        valtozat: "1b",
        kapcsolat: "kiegeszito",
        kizarAzonositok: ["a"],
      }),
    )
    expect(data.listProducts.mock.calls[0]![0].queryParams).toMatchObject({
      id: ["a", "b"],
    })
    expect(mutatott()).toHaveLength(2)
  })
})
