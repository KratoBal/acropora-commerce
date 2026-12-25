import { describe, expect, it } from "vitest"

import { ajandekkartyavalFizetve } from "./ajandekkartya"
import { fizetesiHelyzet } from "./fizetesi-helyzet"
import { paymentTextKeys, type GuestPaymentKind } from "./guest-order"
import { fizetesiAllapot } from "./rendelesek"

/*
  A KOZOS FIZETESI HELYZET ES A KET LAP OSSZEVETESE (kartya 7bfca4eb, acrobot 60978). MI PIROSIT: a szabaly egyik lapon valtozik,
  a masikon nem (a #891 v2 hibaja ilyen volt); a feloldott zarolas canceled allapota elvesz; a bolti fizetes authorized-ja kartyas
  zarolasnak latszik; a lezart rendelesen zarolas-szo all.
*/
const STATES = [
  null,
  "not_paid",
  "awaiting",
  "authorized",
  "partially_authorized",
  "captured",
  "partially_captured",
  "partially_refunded",
  "refunded",
  "canceled",
  "requires_action",
]
const KINDS: (GuestPaymentKind | null)[] = [
  null,
  "card",
  "card_released",
  "card_link",
  "cod",
  "store",
  "transfer",
]

describe("a fizetesi helyzet", () => {
  it("a fajta es az allapot egyutt donti el", () => {
    expect(fizetesiHelyzet("canceled", "card_released")).toBe("feloldott")
    expect(fizetesiHelyzet("not_paid", "card_released")).toBe("feloldott")
    expect(fizetesiHelyzet("not_paid", "card_link")).toBe("linkre_var")
    expect(fizetesiHelyzet("awaiting", "transfer")).toBe("atutalasra_var")
    expect(fizetesiHelyzet("awaiting", null)).toBe("varakozik")
    expect(fizetesiHelyzet("awaiting", "cod")).toBe("atvetelkor")
    expect(fizetesiHelyzet("authorized", "store")).toBe("boltban")
    expect(fizetesiHelyzet("authorized", "card", "closed")).toBe(
      "lezart_zarolas",
    )
    expect(fizetesiHelyzet("authorized", "card", "stocking")).toBeNull()
    expect(fizetesiHelyzet("canceled", "card")).toBeNull()
    expect(fizetesiHelyzet("captured", "cod")).toBeNull()
    expect(fizetesiHelyzet(null, "cod")).toBeNull()
    // an advance by transfer (2b): its own situation; any other method's partial capture keeps the raw status
    expect(fizetesiHelyzet("partially_captured", "transfer")).toBe(
      "eloleg_beerkezett",
    )
    expect(fizetesiHelyzet("partially_captured", "card")).toBeNull()
  })
})

describe("a vendeg-lap es a fiok ugyanazt mondja", () => {
  const vendeg = (state: string | null, kind: GuestPaymentKind | null) => {
    const text = paymentTextKeys(state, kind)?.text ?? ""
    return text.endsWith("awaitingRelease.text")
      ? "feloldva"
      : text.endsWith("advanceReceived.text")
        ? "eloleg"
        : /\.awaiting(Link)?\.text$/.test(text)
          ? "fizetesre_var"
          : "mas"
  }
  const fiok = (state: string | null, kind: GuestPaymentKind | null) => {
    const szo = fizetesiAllapot(state, undefined, kind)
    return szo === "fizetés az áru megérkezése után"
      ? "feloldva"
      : szo === "előleg beérkezett"
        ? "eloleg"
        : szo === "fizetésre vár"
          ? "fizetesre_var"
          : "mas"
  }

  it("minden allapot x fajta eseten: feloldott ugyanott, es ahol a vendeg-lap fizetesre varast mond, ott a fiok is", () => {
    const elteres: string[] = []
    for (const state of STATES)
      for (const kind of KINDS) {
        const v = vendeg(state, kind)
        const f = fiok(state, kind)
        // the one intended difference: a plain card order waiting (rare: the card holds at checkout) has no guest line, while
        // the account list wants a status word and shows the raw "fizetésre vár"
        const szandekos =
          fizetesiHelyzet(state, kind) === "kartya_var" &&
          v === "mas" &&
          f === "fizetesre_var"
        if (v !== f && !szandekos)
          elteres.push(`${state}/${kind}: vendeg ${v}, fiok ${f}`)
      }
    expect(elteres).toEqual([])
  })
})

/*
  A 0 FT-OS RENDELES NEM VAR FIZETESRE (teszt bolt, #332, 2026-12-25): az ajandekkartya mindent fizetett, a Medusa szerint
  "not_paid", es a fiok azt irta: "fizetesre var". PIROS, ha barmelyik lap megint ezt mondja, vagy ha a 0 Ft a tobbi allapotot is
  atirja.
*/
describe("nothing to pay, nothing to wait for", () => {
  it("a 0 Ft order is not awaiting payment, on either page", () => {
    for (const state of ["not_paid", "awaiting"]) {
      for (const kind of KINDS) {
        expect(fizetesiHelyzet(state, kind, null, 0)).toBe("nincs_fizetendo")
        expect(fizetesiAllapot(state, undefined, kind, null, 0)).toBe(
          "kifizetve",
        )
        expect(paymentTextKeys(state, kind, 0)?.label).toBe(
          "guestOrder.payment.paid.label",
        )
      }
    }
  })

  it("an order with something to pay, and a 0 Ft one in any other state, reads as before", () => {
    expect(fizetesiHelyzet("not_paid", null, null, 48500)).toBe("varakozik")
    expect(fizetesiHelyzet("canceled", null, null, 0)).toBeNull()
    expect(fizetesiHelyzet("refunded", null, null, 0)).toBeNull()
  })
})

/*
  AZ AJANDEKKARTYAVAL FIZETETT, MAJD LEMONDOTT RENDELES: a penz visszakerul a kartyara (teszt bolt, #329, 2026-12-25: a
  lemondas utan a kartyan "refund 11500"). A dontes a RENDELES allapotabol jon: a fizetesi allapot gyujto nelkul "not_paid"
  marad (barracuda #1247). PIROS, ha a lap "kifizetve"-t mond, ha a nem kartyas rendelesre is raall, vagy ha az elo kartyas
  rendelest mondja visszajaronak.
*/
describe("a called-off gift card order", () => {
  const LABEL = "guestOrder.payment.returnedToGiftCard.label"
  const card = { ajandekkartya: true, lemondott: true }

  it("canceled in the admin, or closed unsuccessfully: the amount goes back to the card, on either page", () => {
    for (const [state, business, lemondott] of [
      ["not_paid", null, true],
      ["canceled", "closed_unsuccessfully", true],
      ["not_paid", "closed_unsuccessfully", false],
    ] as const) {
      expect(
        fizetesiAllapot(state, undefined, null, business, 0, {
          ...card,
          lemondott,
        }),
      ).toBe("az összeget visszaírjuk az ajándékkártyára")
      expect(
        paymentTextKeys(state, null, 0, {
          giftCard: true,
          canceled: lemondott,
          business,
        })?.label,
      ).toBe(LABEL)
    }
  })

  it("a live gift card order, or a called-off order with no card, reads as before", () => {
    expect(
      fizetesiAllapot("not_paid", undefined, null, "stocking", 0, {
        ajandekkartya: true,
      }),
    ).toBe("kifizetve")
    expect(
      paymentTextKeys("not_paid", null, 0, { giftCard: true })?.label,
    ).toBe("guestOrder.payment.paid.label")
    expect(
      fizetesiAllapot(
        "canceled",
        undefined,
        "card",
        "closed_unsuccessfully",
        0,
        {
          lemondott: true,
        },
      ),
    ).toBe("fizetés törölve")
    expect(
      paymentTextKeys("canceled", "card", 0, { canceled: true }),
    ).toBeNull()
  })
})

// a teszt bolt #332-es rendelese: a kuponnal es kartyaval fizetett vegosszeg -6.1e-21 volt, nem 0
describe("a total a hair off zero", () => {
  it("is zero to the page: nothing to pay, and the gift card paid all", () => {
    expect(fizetesiHelyzet("not_paid", null, null, -6.1e-21)).toBe(
      "nincs_fizetendo",
    )
    expect(
      ajandekkartyavalFizetve({
        total: -6.1e-21,
        credit_lines: [{ id: "c1", reference: "gift_card", amount: 10700 }],
      } as never),
    ).toBe(true)
  })
})
