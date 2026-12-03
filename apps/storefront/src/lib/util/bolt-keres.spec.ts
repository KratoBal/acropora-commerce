import { describe, expect, it, vi } from "vitest"

import { boltKeres } from "./bolt-keres"

/**
 * A WEBSHOP HIBAKODJA A KIRAKATIG (t-20261203-backend-4xx-kod). MI PIROSIT: a torzs `code` mezoje elvesz (az SDK is igy jart); a
 * magyar `message` bekerul az eredmenybe ugy, hogy a hivo megjelenitheti; egy halozati hiba dob (a szerver-muvelet ertekkel ter
 * vissza); a hitelesito fejlec vagy a publikalhato kulcs nem megy el; a torzs nelkuli valasz kodot kap.
 */
const valasz = (allapot: number, torzs: unknown) =>
  new Response(torzs === undefined ? null : JSON.stringify(torzs), {
    status: allapot,
    headers: { "content-type": "application/json" },
  })

describe("boltKeres", () => {
  it("siker: a torzs, a kulcs es a hitelesito fejlec elmegy, a JSON torzs is", async () => {
    const f = vi.fn(async () => valasz(200, { ok: 1 }))
    const eredmeny = await boltKeres(
      {
        boltCime: "https://bolt.example.test",
        kulcs: "pk_x",
        ut: "/store/carts/c1/gift-card",
        method: "POST",
        headers: { authorization: "Bearer t" },
        body: { code: "ABCD" },
      },
      f as never,
    )
    expect(eredmeny).toEqual({ ok: true, adat: { ok: 1 } })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://bolt.example.test/store/carts/c1/gift-card")
    expect(init.method).toBe("POST")
    expect(init.body).toBe('{"code":"ABCD"}')
    expect(init.headers).toMatchObject({
      "x-publishable-api-key": "pk_x",
      authorization: "Bearer t",
      "Content-Type": "application/json",
    })
  })

  it("4xx: az allapotkod ES a torzs kodja megvan, a vevo elott a message nem all (csak naplora)", async () => {
    const f = async () =>
      valasz(409, { code: "gift_card_mixed_cart", message: "Magyar mondat." })
    const eredmeny = await boltKeres(
      { boltCime: "https://b", ut: "/x", method: "DELETE" },
      f as never,
    )
    expect(eredmeny).toEqual({
      ok: false,
      allapot: 409,
      kod: "gift_card_mixed_cart",
      uzenet: "Magyar mondat.",
    })
  })

  it("kod nelkuli, torzs nelkuli vagy nem JSON valasz: allapotkod van, kod nincs", async () => {
    for (const torzs of [
      { message: "x" },
      { code: "  " },
      { code: 5 },
      undefined,
    ])
      expect(
        await boltKeres(
          { boltCime: "https://b", ut: "/x", method: "GET" },
          (async () => valasz(404, torzs)) as never,
        ),
      ).toMatchObject({ ok: false, allapot: 404 })
    const nemJson = await boltKeres(
      { boltCime: "https://b", ut: "/x", method: "GET" },
      (async () => new Response("<html>", { status: 502 })) as never,
    )
    expect(nemJson).toEqual({ ok: false, allapot: 502 })
  })

  it("halozati hiba: nem dob, nincs allapotkod, nincs kod", async () => {
    const eredmeny = await boltKeres(
      { boltCime: "https://b", ut: "/x", method: "GET" },
      (async () => {
        throw new TypeError("fetch failed")
      }) as never,
    )
    expect(eredmeny).toEqual({ ok: false })
  })
})
