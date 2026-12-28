import { describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"

import { utanvetAlcim } from "./utanvet-alcim"

const hu = translator("hu")
const en = translator("en")

const fox = (variant: string, payment_options?: string[]) => ({
  name: "Foxpost csomagpont",
  data: { foxpost_pickup_point: { id: "x", variant, payment_options } },
})
const gls = (type: string, features?: string[]) => ({
  name: "GLS csomagpont",
  data: { gls_pickup_point: { id: "x", type, features } },
})

/**
 * AZ UTANVET ALCIME A VALASZTOTT SZALLITASI MODHOZ (Balazs 2026-12-14 11:52 es 11:53 UTC; cd3f0912; a szovegek szo szerint). MI PIROSIT: ha egy mod rossz szoveget kapna (automatanal keszpenz, futarnal csak kartya, a GLS pont
 * tipusa nelkul konkret allitas); ha a Packeta Z-Pont / Z-BOX "Foxpost automata" lenne; ha a kivalasztott mod nelkul, vagy ismeretlen modnal konkret szoveg jelenne meg (a semleges "Fizetes atvetelkor." marad);
 * ha az angol oldal magyar szoveget kapna.
 */
describe("az utánvét alcíme a szállítási módhoz", () => {
  it("Foxpost automata (A-BOX vagy a nyers FOXPOST): bankkártyával, a Foxpost automatánál", () => {
    for (const v of ["FOXPOST A-BOX", "FOXPOST", "foxpost a-box"])
      expect(utanvetAlcim(fox(v), hu), v).toBe(
        "Fizetés bankkártyával átvételkor a Foxpost automatánál.",
      )
  })

  it("Z-BOX és Z-Pont: a pont SAJÁT fizetési lehetőségei döntenek (acrobot 72104): készpénz és kártya: csomagpontban; csak kártya: automatánál; egyéb vagy hiányzó: semleges", () => {
    expect(utanvetAlcim(fox("Packeta Z-Pont", ["cash", "card"]), hu)).toBe(
      "Fizetés készpénzzel vagy bankkártyával átvételkor a csomagpontban.",
    )
    expect(utanvetAlcim(fox("FOXPOST Z-BOX", ["card"]), hu)).toBe(
      "Fizetés bankkártyával átvételkor az automatánál.",
    )
    expect(utanvetAlcim(fox("FOXPOST Z-BOX", ["CARD", "link"]), hu)).toBe(
      "Fizetés bankkártyával átvételkor az automatánál.",
    )
    for (const [v, opciok] of [
      ["FOXPOST Z-BOX", ["link"]],
      ["Packeta Z-Pont", []],
      ["Packeta Z-Pont", undefined],
      ["Packeta Z-Pont", ["cash"]],
      ["Valami", ["bitcoin"]],
      ["", undefined],
    ] as [string, string[] | undefined][])
      expect(utanvetAlcim(fox(v, opciok), hu), `${v} ${opciok}`).toBe(
        "Fizetés átvételkor.",
      )
  })

  it("az A-BOX Balázs szövegét kapja akkor is, ha a pont nem hoz fizetési lehetőséget", () => {
    expect(utanvetAlcim(fox("FOXPOST A-BOX", undefined), hu)).toBe(
      "Fizetés bankkártyával átvételkor a Foxpost automatánál.",
    )
  })

  it("GLS: a pont típusa dönt (automata: csak kártya), csomagpontnál a pont saját jellemzői; típus nélkül semleges", () => {
    expect(utanvetAlcim(gls("parcel-locker"), hu)).toBe(
      "Fizetés bankkártyával átvételkor a GLS automatánál.",
    )
    for (const [jellemzok, szoveg] of [
      [
        ["delivery", "acceptsCard", "acceptsCash"],
        "Fizetés készpénzzel vagy bankkártyával átvételkor a GLS csomagpontban.",
      ],
      [
        ["acceptsCard"],
        "Fizetés bankkártyával átvételkor a GLS csomagpontban.",
      ],
      [["acceptsCash"], "Fizetés készpénzzel átvételkor a GLS csomagpontban."],
      [["delivery"], "Fizetés átvételkor."],
      [undefined, "Fizetés átvételkor."],
    ] as [string[] | undefined, string][])
      expect(
        utanvetAlcim(gls("parcel-shop", jellemzok), hu),
        `${jellemzok}`,
      ).toBe(szoveg)
    expect(
      utanvetAlcim(
        { name: "GLS csomagpont", data: { gls_pickup_point: { id: "x" } } },
        hu,
      ),
    ).toBe("Fizetés átvételkor.")
  })

  it("GLS házhozszállítás és nehézáru (pont nélkül): a futárnál, készpénzzel vagy kártyával", () => {
    for (const nev of ["GLS házhozszállítás", "GLS nehézáru házhozszállítás"])
      expect(utanvetAlcim({ name: nev, data: {} }, hu), nev).toBe(
        "Fizetés készpénzzel vagy bankkártyával átvételkor a futárnál.",
      )
  })

  it("nincs kiválasztott mód, MPL vagy ismeretlen mód: semleges", () => {
    expect(utanvetAlcim(undefined, hu)).toBe("Fizetés átvételkor.")
    expect(utanvetAlcim(null, hu)).toBe("Fizetés átvételkor.")
    expect(utanvetAlcim({ name: "MPL házhozszállítás", data: {} }, hu)).toBe(
      "Fizetés átvételkor.",
    )
    expect(
      utanvetAlcim(
        { name: "MPL csomagautomata", data: { mpl_pickup_point: { id: "1" } } },
        hu,
      ),
    ).toBe("Fizetés átvételkor.")
  })

  it("az angol oldal angol szöveget kap", () => {
    expect(utanvetAlcim(gls("parcel-locker"), en)).toBe(
      "Pay by card on pickup at the GLS locker.",
    )
    expect(utanvetAlcim({ name: "GLS home", data: {} }, en)).toBe(
      "Pay by cash or card on delivery to the courier.",
    )
  })
})
