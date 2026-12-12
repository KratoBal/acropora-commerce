import { describe, expect, it } from "vitest"
import {
  AJANDEKKARTYA_VASARLAS_HIBA,
  ajandekkartyaVasarlasUzenet,
  budapestiIdopontIso,
  digitalisKosar,
  szallitasKesz,
} from "./ajandekkartya-vasarlas"

/*
  AZ AJÁNDÉKKÁRTYA A KIRAKATON (fc2b3d19, S4). MI PIROSÍT: egy vegyes vagy áru-kosár digitálisnak látszik (elveszti a szállítás
  lépését), vagy egy kártya-kosár szállításra vár; a budapesti időpont a vevő gépének zónájában, vagy a téli/nyári eltolás nélkül
  megy a webshopba; egy nem létező nap (február 30.) átmegy; egy ismeretlen kód néma marad.
*/

const kartya = { metadata: { acropora_line_item_kind: "gift_card" } }
const aru = { metadata: {} }
const dij = { metadata: { acropora_line_item_kind: "fee" } }

describe("a digitális kosár", () => {
  it("csak akkor digitális, ha MINDEN sor ajándékkártya", () => {
    expect(digitalisKosar({ items: [kartya] })).toBe(true)
    expect(digitalisKosar({ items: [kartya, aru] })).toBe(false)
    expect(digitalisKosar({ items: [kartya, dij] })).toBe(false)
    expect(digitalisKosar({ items: [aru] })).toBe(false)
    expect(digitalisKosar({ items: [] })).toBe(false)
    expect(digitalisKosar(null)).toBe(false)
  })

  it("a szállítás kész: van mód, vagy nincs mit szállítani", () => {
    expect(szallitasKesz({ items: [kartya], shipping_methods: [] })).toBe(true)
    expect(szallitasKesz({ items: [aru], shipping_methods: [] })).toBe(false)
    expect(szallitasKesz({ items: [aru], shipping_methods: [{}] })).toBe(true)
  })
})

describe("a budapesti időpont", () => {
  it("télen egy, nyáron két órával korábbi UTC", () => {
    expect(budapestiIdopontIso("2026-12-24", "08:00")).toBe(
      "2026-12-24T07:00:00.000Z",
    )
    expect(budapestiIdopontIso("2027-07-01", "08:00")).toBe(
      "2027-07-01T06:00:00.000Z",
    )
    // az átállás napja: hajnali 3-kor már nyári idő
    expect(budapestiIdopontIso("2027-03-28", "03:30")).toBe(
      "2027-03-28T01:30:00.000Z",
    )
    expect(budapestiIdopontIso("2027-03-28", "01:30")).toBe(
      "2027-03-28T00:30:00.000Z",
    )
  })

  it("rossz alak vagy nem létező nap: null", () => {
    expect(budapestiIdopontIso("2027-02-30", "08:00")).toBeNull()
    expect(budapestiIdopontIso("2027-13-01", "08:00")).toBeNull()
    expect(budapestiIdopontIso("2027-01-01", "24:00")).toBeNull()
    expect(budapestiIdopontIso("holnap", "08:00")).toBeNull()
    expect(budapestiIdopontIso("2027-01-01", "")).toBeNull()
  })
})

describe("a webshop válaszának mondata", () => {
  it("ismert kód a saját kulcsa, ismeretlen vagy hiányzó az általános", () => {
    expect(ajandekkartyaVasarlasUzenet("gift_card_amount_invalid")).toBe(
      "giftCardPage.errorAmount",
    )
    expect(ajandekkartyaVasarlasUzenet("gift_card_purchase_mixed_cart")).toBe(
      "giftCardPage.errorMixedCart",
    )
    expect(ajandekkartyaVasarlasUzenet("valami_mas")).toBe(
      AJANDEKKARTYA_VASARLAS_HIBA,
    )
    expect(ajandekkartyaVasarlasUzenet(undefined)).toBe(
      AJANDEKKARTYA_VASARLAS_HIBA,
    )
  })
})
