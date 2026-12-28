// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))

import { ajandekkartyaDizajnok } from "./ajandekkartya-dizajnok"

/**
 * AZ AJÁNDÉKKÁRTYA DIZÁJNJAINAK LEKÉRÉSE (fc2b3d19 S3).
 *
 * MI PIROSÍT: ha a webshop listája nem változatlanul jön vissza; ha a 404 (a backend még nem ismeri a végpontot) kivételt dob, és
 * a lap leesik; ha a webshop „most nem vehető” válasza (`on_sale: false`) elvész, vagy a mező hiánya zárja a lapot; ha egy MÁS hiba (5xx, hálózat) üres listára szelídül, és az ISR a próbakártyákat tárolja az OS dizájnjai helyett;
 * ha a lekérés nem a `gift-card-designs` címkét viszi, amit a backend az OS mentésekor ürít.
 */
describe("az ajándékkártya dizájnjainak lekérése", () => {
  beforeEach(() => sdk.client.fetch.mockReset())

  it("a webshop listája, vagy üres lista, ha nincs", async () => {
    const designs = [
      { slug: "fenyo", name_hu: "Fenyő", name_en: "Pine", image_url: null },
    ]
    sdk.client.fetch.mockResolvedValueOnce({ designs })
    expect(await ajandekkartyaDizajnok()).toEqual({
      dizajnok: designs,
      veheto: true,
    })
    sdk.client.fetch.mockResolvedValueOnce({ designs: [] })
    expect(await ajandekkartyaDizajnok()).toEqual({
      dizajnok: [],
      veheto: true,
    })
    sdk.client.fetch.mockResolvedValueOnce({ designs: null })
    expect(await ajandekkartyaDizajnok()).toEqual({
      dizajnok: [],
      veheto: true,
    })
  })

  it("a 404 (ismeretlen végpont) üres lista, minden más hiba továbbmegy", async () => {
    sdk.client.fetch.mockRejectedValueOnce({ status: 404 })
    expect(await ajandekkartyaDizajnok()).toEqual({
      dizajnok: [],
      veheto: true,
    })
    sdk.client.fetch.mockRejectedValueOnce({ status: 500 })
    await expect(ajandekkartyaDizajnok()).rejects.toMatchObject({ status: 500 })
    sdk.client.fetch.mockRejectedValueOnce(new Error("ECONNREFUSED"))
    await expect(ajandekkartyaDizajnok()).rejects.toThrow("ECONNREFUSED")
  })

  it("csak a kimondott on_sale: false zár; a mező nélküli válasz (régi háttér) a mai módon vehető", async () => {
    for (const [on_sale, veheto] of [
      [false, false],
      [true, true],
      [undefined, true],
    ]) {
      sdk.client.fetch.mockResolvedValueOnce({ designs: [], on_sale })
      expect((await ajandekkartyaDizajnok()).veheto).toBe(veheto)
    }
  })

  it("a gift-card-designs címkével kér", async () => {
    sdk.client.fetch.mockResolvedValueOnce({ designs: [] })
    await ajandekkartyaDizajnok()
    const [ut, opcio] = sdk.client.fetch.mock.calls[0]
    expect(ut).toBe("/store/gift-card-designs")
    expect(opcio.next.tags).toEqual(["gift-card-designs"])
  })
})
