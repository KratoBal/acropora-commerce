import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { describe, expect, it } from "vitest"

import { hu } from "@lib/i18n/dictionary/hu"
import { translator } from "@lib/i18n/dictionary"
import {
  MEGJEGYZES_MENTES_HIBA,
  MEGJEGYZES_MENTES_HIBA_KOD,
  SZALLITAS_KULCSOK,
  FIZETES_KULCSOK,
  rendelesHibaKod,
  fizetesHibaKod,
  szallitasUzenetKod,
  FIZETES_ELUTASITVA,
  FIZETES_MOST_NEM_SIKERULT,
  RENDELES_ELUTASITVA,
  RENDELES_MOST_NEM_SIKERULT,
  SZALLITAS_ELUTASITVA,
  SZALLITAS_MOST_NEM_SIKERULT,
  JOGI_DOKUMENTUM_HIANY_KOD,
  RENDELES_TELEFON_HIANY,
  TELEFON_HIANY_KOD,
  AR_VALTOZOTT_KOD,
  KESZLET_KEVES_KOD,
  RENDELES_AR_VALTOZOTT,
  arValtozottAzUzenetben,
  JOVAIRAS_ELUTASITVA,
  jovairasElutasitva,
  RENDELES_JOGI_HIANY,
  fizetesHibaUzenet,
  fizetesUzenet,
  RENDELES_KEDVEZMENY_BONTAS,
  RENDELES_KARTYA_NEM_VEHETO,
  RENDELES_SAJAT_KEDVEZMENY_KUPON,
  rendelesHibaUzenet,
  rendelesHibaParameterek,
  rendelesUzenet,
  szallitasUzenet,
} from "./penztar-uzenet"

/**
 * A PÉNZTÁR HÁROM MONDATPÁRJA.
 *
 * A vágás mindháromnál ugyanaz (4xx kontra minden más), a MONDATOK viszont
 * nem: a vevő más teendőt kap attól, hogy a szállítási módot kell-e
 * újraválasztania, a fizetésit, vagy azt kell megnéznie, átment-e a rendelése.
 *
 * === KALIBRÁCIÓ (2026-09-14, fej 2fffd47; minden körben 37 teszt futott le) ===
 *
 * A jóslat FÁJLBAN állt a futtatás előtt
 * (`agents/murena/scripts/joslat-penztar-hiba.md`), a cáfolati feltételekkel.
 *
 *   a vágás mindhárom párra a 4xx-ágat adja   6 piros (páronként 2)
 *   a szállítás és a fizetés mondata egybeesik 1 piros („nincs két egyforma")
 *
 * AZ ELSŐHÖZ 9-ET JÓSOLTAM, ÉS 6 LETT. A jóslatom volt rossz, nem a teszt: a
 * komponens-szeletek az adatréteget mockolják, tehát a `vagas` függvényt el sem
 * érik, a rendelés-mondat ellenőrzős szelete pedig a KONSTANSOKAT méri, nem a
 * leképezést. Amit a jóslat MELLÉ írtam -- hogy a lényeg nem a szám, hanem hogy
 * mindhárom párból pirosodjon -- az teljesült: 2, 2, 2.
 *
 * A MÁSODIK EGY PIROSA NEM HIÁNYOSSÁG: a többi szelet a saját konstansához
 * méri a kimenetet, tehát egy egybeesést KIZÁRÓLAG a halmaz-kontroll fog meg.
 */

const PAROK = [
  {
    nev: "szállítási mód",
    fuggveny: szallitasUzenet,
    elutasitva: SZALLITAS_ELUTASITVA,
    egyeb: SZALLITAS_MOST_NEM_SIKERULT,
  },
  {
    nev: "fizetési mód",
    fuggveny: fizetesUzenet,
    elutasitva: FIZETES_ELUTASITVA,
    egyeb: FIZETES_MOST_NEM_SIKERULT,
  },
  {
    nev: "rendelés",
    fuggveny: rendelesUzenet,
    elutasitva: RENDELES_ELUTASITVA,
    egyeb: RENDELES_MOST_NEM_SIKERULT,
  },
]

describe.each(PAROK)("a $nev üzenete az állapotkódból következik", (par) => {
  it("a 4xx a vevő VÁLASZTÁSÁRA mutat", () => {
    expect(par.fuggveny(400)).toBe(par.elutasitva)
    expect(par.fuggveny(409)).toBe(par.elutasitva)
    expect(par.fuggveny(422)).toBe(par.elutasitva)
  })

  it("az 5xx és a kód nélküli hiba NEM a választásra mutat", () => {
    expect(par.fuggveny(500)).toBe(par.egyeb)
    expect(par.fuggveny(503)).toBe(par.egyeb)
    expect(par.fuggveny(undefined)).toBe(par.egyeb)
  })

  it("a határok a 400 és a 499 között húzódnak", () => {
    expect(par.fuggveny(399)).toBe(par.egyeb)
    expect(par.fuggveny(400)).toBe(par.elutasitva)
    expect(par.fuggveny(499)).toBe(par.elutasitva)
    expect(par.fuggveny(500)).toBe(par.egyeb)
  })

  /**
   * ISMERT POZITÍV KONTROLL páronként: a két mondat tényleg különbözik.
   * Enélkül a fenti tíz állítást egy összeomlott pár is kielégítené.
   */
  it("a pár két mondata nem ugyanaz", () => {
    expect(par.elutasitva).not.toBe(par.egyeb)
  })

  it("mindkét mondat magyar, és ékezetes", () => {
    expect(par.elutasitva).toMatch(/[áéíóöőúüű]/)
    expect(par.egyeb).toMatch(/[áéíóöőúüű]/)
  })
})

/**
 * ÉS A HÁROM PÁR SEM OLVAD EGYBE.
 *
 * Ez nem szőrszálhasogatás, hanem épp az, amiért az egészet csináljuk: a
 * legkézenfekvőbb „egyszerűsítés" az lenne, hogy mindhárom lépés ugyanazt az
 * általános mondatot kapja. Attól a vevő megint nem tudná, mit csináljon --
 * csak most magyarul nem tudná.
 */
describe("a hat mondat mind különbözik", () => {
  it("nincs két egyforma", () => {
    const mind = [
      SZALLITAS_ELUTASITVA,
      SZALLITAS_MOST_NEM_SIKERULT,
      FIZETES_ELUTASITVA,
      FIZETES_MOST_NEM_SIKERULT,
      RENDELES_ELUTASITVA,
      RENDELES_MOST_NEM_SIKERULT,
    ]

    expect(new Set(mind).size).toBe(6)
  })

  /**
   * A RENDELÉS MONDATA NEM KÜLD VAK ÚJRAPRÓBÁLÁSRA.
   *
   * Ha a hiba a válasz útján keletkezett, a rendelés LEHET, hogy létrejött, és
   * egy vak újrapróbálás második rendelést szülhet. Hogy a Medusa
   * `cart.complete` hívása idempotens-e, azt NEM mértem meg (ahhoz valódi
   * rendelést kellene indítani az élő bolton). Ezért a mondat előbb
   * megnézetni kér, és ez mindkét lehetséges világban helyes tanács.
   */
  it("a rendelés hibája ellenőrzésre kér, nem újrapróbálásra", () => {
    expect(RENDELES_MOST_NEM_SIKERULT).toContain("nézd meg")
    expect(RENDELES_MOST_NEM_SIKERULT).not.toMatch(/Próbáld meg újra\./)
    expect(SZALLITAS_MOST_NEM_SIKERULT).toMatch(/Próbáld meg újra\./)
  })
})

/**
 * A LEADÁS HIBÁJA A BONTÁS KEDVEZMÉNY-KÓDJÁRA (P4-3c). MI PIROSÍT: ha a kódra
 * nem a teendőt mondó mondat jön; ha minden más hiba is azt kapja.
 */
describe("a leadás hibájának mondata", () => {
  it("a bontás kedvezmény-kódjára a saját mondata, minden másra a mai vágás", () => {
    expect(
      rendelesHibaUzenet(
        new Error("split_discount_changed: the discount changes"),
      ),
    ).toBe(RENDELES_KEDVEZMENY_BONTAS)
    const elutasitas = Object.assign(
      new Error("Some pickup items cannot be collected"),
      { status: 400 },
    )
    expect(rendelesHibaUzenet(elutasitas)).toBe(RENDELES_ELUTASITVA)
    expect(rendelesHibaUzenet(new Error("fetch failed"))).toBe(
      RENDELES_MOST_NEM_SIKERULT,
    )
  })
})

/**
 * A JOGI KAPU MONDATA (kartya f6cb0a51). MI PIROSIT: ha a vevo a kapu
 * elutasitasara a „nezd at a kosarat” mondatot kapna; ha a kod elter a hatter
 * kodjatol (akkor a kapu ugy nez ki, mint egy altalanos elutasitas); ha a
 * fizetes inditasa kimarad a sorbol.
 */
describe("a jogi kapu mondata", () => {
  const kapu = Object.assign(
    new Error("legal_documents_missing: A rendelés jelenleg nem adható le"),
    { status: 400 },
  )

  it("a leadásnál és a fizetés indításánál a saját mondata, nem a kosár átnézése", () => {
    expect(rendelesHibaUzenet(kapu)).toBe(RENDELES_JOGI_HIANY)
    expect(fizetesHibaUzenet(kapu)).toBe(RENDELES_JOGI_HIANY)
    expect(RENDELES_JOGI_HIANY).not.toBe(RENDELES_ELUTASITVA)
  })

  it("más 4xx hibára a mai vágás marad", () => {
    const masik = Object.assign(new Error("Nincs ilyen mód"), { status: 400 })
    expect(fizetesHibaUzenet(masik)).toBe(FIZETES_ELUTASITVA)
    expect(rendelesHibaUzenet(masik)).toBe(RENDELES_ELUTASITVA)
  })

  it("a kód azonos a háttér kódjával", () => {
    const hatter = readFileSync(
      resolve(
        __dirname,
        "../../../../backend/src/workflows/utils/legal-documents.ts",
      ),
      "utf8",
    )
    expect(hatter).toContain(
      `LEGAL_NOT_READY_CODE = "${JOGI_DOKUMENTUM_HIANY_KOD}"`,
    )
  })
})

/**
 * A SZÁLLÍTÁS HIBAMONDATAI KÉT HELYEN ÁLLNAK: a konstansban (a szerver-művelet
 * naplójának és a régi hívóknak) és a szótárban (a böngésző ezt írja ki). A
 * kettő nem csúszhat el: a magyar szótár betű szerint a konstans.
 */
describe("a szállítási hiba szótár-kulcsa", () => {
  it("a magyar szótár betű szerint a konstans mondata", () => {
    const hu_ = translator("hu")
    for (const [kulcs, mondat] of SZALLITAS_KULCSOK) {
      expect(hu_(kulcs), kulcs).toBe(mondat)
    }
    expect(hu_(MEGJEGYZES_MENTES_HIBA_KOD)).toBe(MEGJEGYZES_MENTES_HIBA)
    expect(hu.checkoutShipping.errorRejected).toBe(SZALLITAS_ELUTASITVA)
  })

  it("a vágás a mondatéval egyezik: 4xx az elutasítás, minden más a most-nem-sikerült", () => {
    expect(szallitasUzenetKod(422)).toBe("checkoutShipping.errorRejected")
    expect(szallitasUzenetKod(500)).toBe("checkoutShipping.errorFailed")
    expect(szallitasUzenetKod(undefined)).toBe("checkoutShipping.errorFailed")
  })
})

describe("a fizetés és a rendelés hibájának szótár-kulcsa", () => {
  it("a magyar szótár betű szerint a konstans mondata, mind a hétre", () => {
    const hu_ = translator("hu")
    for (const [kulcs, mondat] of FIZETES_KULCSOK) {
      expect(hu_(kulcs), kulcs).toBe(mondat)
    }
  })

  it("a rendelés hibája: jogi hiány, bontás, 4xx, egyéb", () => {
    expect(rendelesHibaKod(new Error("legal_documents_missing x"))).toBe(
      "checkoutPayment.errLegalMissing",
    )
    expect(rendelesHibaKod(new Error("split_discount_changed"))).toBe(
      "checkoutPayment.errSplitDiscount",
    )
    expect(rendelesHibaKod({ status: 422 })).toBe(
      "checkoutPayment.errOrderRejected",
    )
    expect(rendelesHibaKod(undefined)).toBe("checkoutPayment.errOrderFailed")
  })

  it("a fizetés hibája: jogi hiány vagy a 4xx-vágás", () => {
    expect(fizetesHibaKod(new Error("legal_documents_missing"))).toBe(
      "checkoutPayment.errLegalMissing",
    )
    expect(fizetesHibaKod({ status: 400 })).toBe(
      "checkoutPayment.errPaymentRejected",
    )
    expect(fizetesHibaKod(undefined)).toBe("checkoutPayment.errPaymentFailed")
  })
})

/*
  RÉGI KOSÁRBAN MARADT AJÁNDÉKKÁRTYA, AMIKOR KÁRTYA NEM VEHETŐ (7d973b2c). MI PIROSÍT: a vevő az általános "nézd át a kosarat" mondatot
  kapja; a kód eltér a háttérétől.
*/
describe("az ajándékkártya eladása áll", () => {
  it("a háttér üzenete a saját mondatát kapja, és a kód az övé", () => {
    const hatter = readFileSync(
      resolve(
        __dirname,
        "../../../../backend/src/workflows/utils/gift-card-purchase.ts",
      ),
      "utf8",
    )
    const [, kod, mondat] = hatter.match(
      /GIFT_CARD_SALE_OFF: GiftCardPurchaseRefusal = \{\s*code: "([a-z_]+)",\s*message: "([^"]+)"/,
    )!
    expect(mondat).toBe(RENDELES_KARTYA_NEM_VEHETO)
    const hiba = new Error(`${kod}: ${mondat}`)
    expect(rendelesHibaUzenet(hiba)).toBe(RENDELES_KARTYA_NEM_VEHETO)
    expect(rendelesHibaKod(hiba)).toBe("giftCardPage.unavailable")
  })
})

/*
  A SAJÁT KEDVEZMÉNY MELLETT NINCS KUPON (20713f62, Balázs 2026-11-19). MI PIROSÍT: a belépés előtt felvett kupon a
  lezáráson az általános "nézd át a kosarat" mondatot kapja; a szótár mondata elcsúszik a konstanstól; a kód eltér a
  háttér kódjától.
*/
describe("a saját kedvezmény kuponja a lezáráson", () => {
  const hiba = new Error(
    "personal_discount_coupon: a customer with an own discount cannot use a coupon (TAVASZ10)",
  )

  it("a saját mondatát kapja, és a szótár-kulcsa az övé", () => {
    expect(rendelesHibaUzenet(hiba)).toBe(RENDELES_SAJAT_KEDVEZMENY_KUPON)
    expect(rendelesHibaKod(hiba)).toBe(
      "checkoutPayment.errPersonalDiscountCoupon",
    )
    expect(translator("hu")("checkoutPayment.errPersonalDiscountCoupon")).toBe(
      RENDELES_SAJAT_KEDVEZMENY_KUPON,
    )
  })

  it("a kód azonos a háttér kódjával", () => {
    const hatter = readFileSync(
      resolve(
        __dirname,
        "../../../../backend/src/workflows/utils/personal-discount-coupon.ts",
      ),
      "utf8",
    )
    expect(hatter).toContain(
      'PERSONAL_DISCOUNT_COUPON = "personal_discount_coupon"',
    )
  })
})

/**
 * A KOSAR ARA KOZBEN MEGVALTOZOTT (kartya ae3b5c4d; mert 2026-12-21: egy lejart akcios arral leadott rendeles). A hatter a leadas es a kartyas
 * fizetes inditasa elott ujraarazza a kosarat, es ha egy ar eltert, `cart_price_changed:` kodu hibaval megall. MI PIROSIT: ha a vevo a
 * szokasos "nem sikerult" mondatot kapna (nem tudna, hogy az ar valtozott, es nem terhelodott semmi); ha a mondat es a szotar kulcsa elter;
 * ha a kod elter a hatterbeli kodtol; ha egy mas hiba kapna ezt a mondatot.
 */
describe("a kosar-ar valtozasanak hibaja", () => {
  const hiba = new Error(
    `${AR_VALTOZOTT_KOD}: the prices in the cart changed; nothing was charged`,
  )

  it("a leadas es a fizetes-inditas hibaja a sajat mondatot es a sajat szotar-kulcsot kapja", () => {
    expect(rendelesHibaUzenet(hiba)).toBe(RENDELES_AR_VALTOZOTT)
    expect(rendelesHibaKod(hiba)).toBe("checkoutPayment.errPriceChanged")
    expect(translator("hu")("checkoutPayment.errPriceChanged")).toBe(
      RENDELES_AR_VALTOZOTT,
    )
  })

  it("az angol szotarban is van mondat, es nem a magyar", () => {
    const en = translator("en")("checkoutPayment.errPriceChanged")
    expect(en.length).toBeGreaterThan(20)
    expect(en).not.toBe(RENDELES_AR_VALTOZOTT)
  })

  it("csak a kodos uzenet ismeri fel: mas hiba nem kapja", () => {
    expect(arValtozottAzUzenetben(hiba)).toBe(true)
    expect(arValtozottAzUzenetben(new Error("valami mas"))).toBe(false)
    expect(arValtozottAzUzenetben(undefined)).toBe(false)
    expect(rendelesHibaUzenet(new Error("valami mas"))).not.toBe(
      RENDELES_AR_VALTOZOTT,
    )
  })

  it("a kod azonos a hatter kodjaval", () => {
    const hatter = readFileSync(
      resolve(
        __dirname,
        "../../../../backend/src/workflows/utils/cart-price-guard.ts",
      ),
      "utf8",
    )
    expect(hatter).toContain(`CART_PRICE_CHANGED_CODE = "${AR_VALTOZOTT_KOD}"`)
  })
})

// card 1451a856: a shortage at completion names the product (the backend adds its lines together)
describe("nincs ennyi raktaron a leadasnal", () => {
  const hiba = new Error(
    `${KESZLET_KEVES_KOD}:[{"title":"Korallsó $& 20 kg"},{"title":"Pumpa"}]`,
  )

  it("a mondat a termekeket nevezi meg, a kulcs es a helyorzo ugyanazt adja mindket nyelven", () => {
    expect(rendelesHibaKod(hiba)).toBe("checkoutPayment.errNotEnoughStock")
    const parameterek = rendelesHibaParameterek(hiba)
    expect(parameterek).toEqual({ title: "Korallsó $& 20 kg, Pumpa" })
    expect(
      translator("hu")("checkoutPayment.errNotEnoughStock", parameterek),
    ).toBe(rendelesHibaUzenet(hiba))
    expect(rendelesHibaUzenet(hiba)).toContain(
      "Korallsó $& 20 kg, Pumpa: ebből nincs ennyi raktáron",
    )
    expect(
      translator("en")("checkoutPayment.errNotEnoughStock", parameterek),
    ).toContain("Pumpa: there is not enough of this in stock")
  })

  it("nev nelkul az altalanos mondat marad", () => {
    for (const uzenet of [`${KESZLET_KEVES_KOD}:[]`, `${KESZLET_KEVES_KOD}:x`])
      expect(rendelesHibaKod(new Error(uzenet))).not.toBe(
        "checkoutPayment.errNotEnoughStock",
      )
  })

  it("a kod azonos a hatter kodjaval", () => {
    const hatter = readFileSync(
      resolve(
        __dirname,
        "../../../../backend/src/workflows/utils/sold-lines.ts",
      ),
      "utf8",
    )
    expect(hatter).toContain(`NOT_ENOUGH_CODE = "${KESZLET_KEVES_KOD}"`)
  })
})

// card 125456f5: the server refuses a courier cart without a phone number; the buyer is told where to add it, not "check your cart"
describe("a hiányzó telefonszám elutasítása", () => {
  const elutasitas = Object.assign(
    new Error(`${TELEFON_HIANY_KOD}: A futáros szállításhoz telefonszám kell.`),
    { status: 400 },
  )

  it("says to add the number, at the card start and at placing", () => {
    expect(rendelesHibaUzenet(elutasitas)).toBe(RENDELES_TELEFON_HIANY)
    expect(fizetesHibaUzenet(elutasitas)).toBe(RENDELES_TELEFON_HIANY)
    expect(rendelesHibaKod(elutasitas)).toBe("checkoutPayment.errPhoneMissing")
    expect(fizetesHibaKod(elutasitas)).toBe("checkoutPayment.errPhoneMissing")
  })

  it("the code is the backend's code", () => {
    const hatter = readFileSync(
      resolve(
        __dirname,
        "../../../../backend/src/workflows/utils/delivery-phone.ts",
      ),
      "utf8",
    )
    expect(hatter).toContain(
      `DELIVERY_PHONE_MISSING_CODE = "${TELEFON_HIANY_KOD}"`,
    )
  })
})

/** WHAT TURNS IT RED: a code the shop does not send, a sentence apart from the dictionary's, the general "look the cart over" for a refused credit. */
describe("a credit on the cart stopped the placing", () => {
  const forras = ["cart-credit-guard.ts", "loyalty/loyalty-credit.ts"]
    .map((f) =>
      readFileSync(
        resolve(__dirname, "../../../../backend/src/workflows/utils", f),
        "utf8",
      ),
    )
    .join("\n")
  it.each(JOVAIRAS_ELUTASITVA)("%s", (kod, kulcs, mondat) => {
    expect(forras).toContain(`_CODE = "${kod}"`)
    const hiba = Object.assign(new Error(`${kod}: a bolt belső mondata`), {
      status: 400,
    })
    expect(rendelesHibaKod(hiba)).toBe(kulcs)
    expect(rendelesHibaUzenet(hiba)).toBe(mondat)
    expect(translator("hu")(kulcs)).toBe(mondat)
    expect(jovairasElutasitva(hiba)).toBe(true)
  })
  it("another refusal is not one of these", () => {
    const hiba = Object.assign(new Error("cart_price_changed: x"), {
      status: 400,
    })
    expect(jovairasElutasitva(hiba)).toBe(false)
    expect(rendelesHibaKod(hiba)).toBe("checkoutPayment.errPriceChanged")
  })
})
