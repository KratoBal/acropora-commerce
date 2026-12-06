import { describe, expect, it } from "vitest"

import {
  LINK_FIZETES_MOST_NEM_SIKERULT,
  linkHibaUzenet,
  linkVisszateresiCim,
  stripeVisszateresSikeres,
} from "./rendeles-fizetese"

/**
 * Ami pirosit: a hatter magyar 4xx mondata elveszik (a vevo nem tudja, mit
 * tegyen), vagy egy 5xx / halozati hiba belso szovege a vevo ele kerul; a
 * Stripe visszateresi parametereibol rossz dontes szuletik.
 */
describe("rendeles fizetese segedek", () => {
  // t-20261203-backend-4xx-kod: a webshop 4xx valaszanak KODJA dont, a vevo a sajat nyelven a szotar mondatat kapja
  it("minden linkes kodhoz sajat szotar-kulcs tartozik, a hatter magyar mondata nem jut a vevohoz", () => {
    expect(
      [
        [409, "payment_link_paid"],
        [409, "payment_link_expired"],
        [409, "payment_link_superseded"],
        [409, "payment_in_progress"],
        [400, "payment_not_confirmed"],
        [404, "payment_link_not_found"],
      ].map(([allapot, kod]) =>
        linkHibaUzenet(allapot as number, kod as string),
      ),
    ).toEqual([
      { kod: "guestOrder.payLink.refusal.paid" },
      { kod: "guestOrder.payLink.refusal.expired" },
      { kod: "guestOrder.payLink.refusal.superseded" },
      { kod: "guestOrder.payLink.refusal.inProgress" },
      { kod: "guestOrder.payLink.refusal.notConfirmed" },
      { kod: "guestOrder.payLink.refusal.notFound" },
    ])
  })

  it("a probalkozas-korlat (429) a sajat mondatat adja, a kodtol fuggetlenul (a hatter 429-e kod nelkul jon)", () => {
    for (const kod of [undefined, "too_many_requests", "payment_link_paid"])
      expect(linkHibaUzenet(429, kod)).toEqual({
        kod: "guestOrder.payLink.refusal.tooMany",
      })
    // a masik 4xx es az 5xx valtozatlan
    expect(linkHibaUzenet(409, undefined).kod).toBe("guestOrder.payLink.failed")
    expect(linkHibaUzenet(503, undefined).kod).toBe("guestOrder.payLink.failed")
  })

  it("ismeretlen kod, kod nelkuli valasz, 5xx es halozati hiba: a sajat 'most nem sikerult' kulcsunk, szerver-uzenet nelkul", () => {
    for (const [allapot, kod] of [
      [409, "valami_uj"],
      [409, undefined],
      [500, "payment_link_paid"],
      [undefined, "payment_link_paid"],
    ] as const)
      expect(linkHibaUzenet(allapot, kod)).toEqual({
        kod: LINK_FIZETES_MOST_NEM_SIKERULT,
      })
  })

  it("a visszateresi cim a link sajat lapja", () => {
    expect(linkVisszateresiCim("https://shop.example.test", "hu", "a.b")).toBe(
      "https://shop.example.test/hu/rendeles-fizetese/a.b",
    )
  })

  it("a Stripe visszaterese: sikeres, sikertelen, vagy nem is visszateres", () => {
    expect(
      stripeVisszateresSikeres(
        new URLSearchParams("payment_intent=pi&redirect_status=succeeded"),
      ),
    ).toBe(true)
    expect(
      stripeVisszateresSikeres(
        new URLSearchParams("payment_intent=pi&redirect_status=failed"),
      ),
    ).toBe(false)
    expect(
      stripeVisszateresSikeres(
        new URLSearchParams("redirect_status=succeeded"),
      ),
    ).toBeNull()
    expect(stripeVisszateresSikeres(new URLSearchParams(""))).toBeNull()
  })
})
