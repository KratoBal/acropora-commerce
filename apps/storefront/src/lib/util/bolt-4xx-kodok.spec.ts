import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

import { en } from "@lib/i18n/dictionary/en"
import { hu } from "@lib/i18n/dictionary/hu"

import { ajandekkartyaUzenet } from "./ajandekkartya"
import { linkHibaUzenet } from "./rendeles-fizetese"

/**
 * A WEBSHOP MINDEN VEVONEK SZANT 4xx KODJA SZOTAR-SORT KAP (t-20261203-backend-4xx-kod). A kodokat a webshop forrasa mondja (az
 * ajandekkartya vegpontja es a fizetesi link hibai); ez a spec onnan olvassa ki oket, es mindegyikhez kell kulcs. MI PIROSIT: a
 * webshop uj 4xx kodot kap, a kirakat pedig nem tud rola (a vevo az altalanos mondatot latna, vagy magyart az angol boltban); a
 * kulcs egyik nyelven hianyzik; egy kod ket kulcsra mutat.
 */
const BACKEND = join(__dirname, "../../../../backend/src")
const olvas = (ut: string) => readFileSync(join(BACKEND, ut), "utf8")

const kodok = (forras: string, minta: RegExp) =>
  Array.from(forras.matchAll(minta))
    .map((m) => m[1]!)
    .sort()

const kulcs = (szotar: unknown, ut: string): unknown =>
  ut
    .split(".")
    .reduce<unknown>(
      (o, k) => (o as Record<string, unknown> | undefined)?.[k],
      szotar,
    )

describe("a webshop 4xx kodjai a kirakat szotaraban", () => {
  const kartyaForras = olvas("api/store/carts/[id]/gift-card/route.ts")
  const kartyaKodok = Array.from(
    new Set(
      kodok(kartyaForras, /code:\s*"([a-z_]+)"/g).concat(
        kodok(kartyaForras, /const GIFT_CARD_[A-Z_]+ = "([a-z_]+)"/g),
      ),
    ),
  ).sort()
  const linkKodok = kodok(
    olvas("workflows/utils/order-payment/pay-by-link.ts").match(
      /PAY_LINK_CODES = \{[\s\S]*?\} as const/,
    )![0],
    /:\s*"([a-z_]+)"/g,
  )

  it("a mérő olvasható kódokat talál (pozitív kontroll)", () => {
    expect(kartyaKodok.length).toBeGreaterThanOrEqual(6)
    expect(linkKodok.length).toBe(6)
  })

  it("minden ajándékkártya-kódnak van külön, mindkét nyelven kitöltött szótár-kulcsa (az 'unusable' a régi kulcs)", () => {
    const kulcsok = kartyaKodok.map((kod) => ajandekkartyaUzenet(409, kod).kod)
    for (const [kod, k] of kartyaKodok.map((kod, i) => [kod, kulcsok[i]!])) {
      // a kód ismert: nem a "most nem ellenőrizhető" általános sorra esett
      expect(k, kod).not.toBe("cartPage.giftCardUnavailable")
      expect(typeof kulcs(hu, k!), `hu ${k}`).toBe("string")
      expect(typeof kulcs(en, k!), `en ${k}`).toBe("string")
    }
    expect(new Set(kulcsok).size).toBe(kulcsok.length)
  })

  it("minden fizetési-link kódnak van külön, mindkét nyelven kitöltött szótár-kulcsa", () => {
    const kulcsok = linkKodok.map((kod) => linkHibaUzenet(409, kod).kod)
    linkKodok.forEach((kod, i) => {
      expect(kulcsok[i], kod).not.toBe("guestOrder.payLink.failed")
      expect(typeof kulcs(hu, kulcsok[i]!), `hu ${kulcsok[i]}`).toBe("string")
      expect(typeof kulcs(en, kulcsok[i]!), `en ${kulcsok[i]}`).toBe("string")
    })
    expect(new Set(kulcsok).size).toBe(kulcsok.length)
  })
})
