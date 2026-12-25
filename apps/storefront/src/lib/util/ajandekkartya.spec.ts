import { describe, expect, it } from "vitest"

import {
  ajandekkartyaJovairas,
  ajandekkartyaUzenet,
  ajandekkartyavalFizetve,
  KARTYA_MOST_NEM_ELLENORIZHETO,
  KARTYA_NEM_HASZNALHATO,
} from "./ajandekkartya"

/**
 * AZ AJÁNDÉKKÁRTYA A KOSÁRBAN (495c0007).
 *
 * MI PIROSÍT: egy másik jóváírás ajándékkártyának látszik; a kártya „mindent fizet”, holott maradt fizetendő; egy
 * hálózati hibára azt mondjuk, hogy rossz a kód; a 409-es webshop-mondat elvész.
 */
const kartya = {
  amount: 6000,
  reference: "gift_card",
  metadata: { code_last4: "H4BW" },
}

describe("ajandekkartyaJovairas", () => {
  it("a gift_card sort olvassa, mást nem", () => {
    expect(ajandekkartyaJovairas({ credit_lines: [kartya] })).toEqual({
      osszeg: 6000,
      utolso4: "H4BW",
    })
    expect(
      ajandekkartyaJovairas({
        credit_lines: [{ amount: 100, reference: "loyalty" }, null],
      }),
    ).toBeNull()
    expect(ajandekkartyaJovairas({})).toBeNull()
  })

  // kártya d305e78a: a visszaírt többlet negatív sor; piros: csak az első sor számít (12 000 a 11 500 helyett)
  it("a kártyára visszaírt összeget levonja", () => {
    const vissza = { ...kartya, amount: -500, metadata: null }
    expect(ajandekkartyaJovairas({ credit_lines: [kartya, vissza] })).toEqual({
      osszeg: 5500,
      utolso4: "H4BW",
    })
    expect(
      ajandekkartyaJovairas({
        credit_lines: [kartya, { ...vissza, amount: -6000 }],
      }),
    ).toBeNull()
  })

  it("csak akkor fizet mindent, ha van kártya ÉS a végösszeg nulla", () => {
    expect(ajandekkartyavalFizetve({ total: 0, credit_lines: [kartya] })).toBe(
      true,
    )
    expect(
      ajandekkartyavalFizetve({ total: 6700, credit_lines: [kartya] }),
    ).toBe(false)
    expect(ajandekkartyavalFizetve({ total: 0, credit_lines: [] })).toBe(false)
  })
})

describe("ajandekkartyaUzenet", () => {
  // t-20261203-backend-4xx-kod: a webshop 4xx valaszanak KODJA dont, a vevo a sajat nyelven a szotar mondatat kapja
  it("minden kodhoz sajat szotar-kulcs tartozik, a webshop magyar mondata nem jut a vevohoz", () => {
    expect(ajandekkartyaUzenet(400, "gift_card_unusable")).toEqual({
      kod: KARTYA_NEM_HASZNALHATO,
    })
    expect(
      [
        "gift_card_mixed_cart",
        "gift_card_with_loyalty",
        "gift_card_nothing_to_pay",
        "cart_not_found",
        "cart_already_ordered",
      ].map((kod) => ajandekkartyaUzenet(409, kod)),
    ).toEqual([
      { kod: "cartPage.giftCardMixedCart" },
      { kod: "cartPage.giftCardWithLoyalty" },
      { kod: "cartPage.giftCardNothingToPay" },
      { kod: "cartPage.giftCardNoCart" },
      { kod: "cartPage.giftCardCartOrdered" },
    ])
  })

  it("kod nelkul 400: nem hasznalhato; minden mas (5xx, halozat, ismeretlen kod): most nem ellenorizheto", () => {
    expect(ajandekkartyaUzenet(400)).toEqual({ kod: KARTYA_NEM_HASZNALHATO })
    for (const [allapot, kod] of [
      [409, undefined],
      [409, "valami_uj"],
      [500, undefined],
      [500, "gift_card_mixed_cart_nem"],
      [undefined, undefined],
    ] as const)
      expect(ajandekkartyaUzenet(allapot, kod)).toEqual({
        kod: KARTYA_MOST_NEM_ELLENORIZHETO,
      })
  })

  it("szerver-uzenet sosem all a valaszban: a kirakat a kod alapjan fordit", () => {
    for (const kod of ["gift_card_mixed_cart", "cart_not_found", undefined])
      expect(ajandekkartyaUzenet(409, kod)).not.toHaveProperty("szerverUzenet")
  })
})
