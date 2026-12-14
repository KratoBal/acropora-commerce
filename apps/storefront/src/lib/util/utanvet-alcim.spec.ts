import { describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"

import { utanvetAlcim } from "./utanvet-alcim"

const hu = translator("hu")
const en = translator("en")

const fox = (variant: string) => ({
  name: "Foxpost csomagpont",
  data: { foxpost_pickup_point: { id: "x", variant } },
})
const gls = (type: string) => ({
  name: "GLS csomagpont",
  data: { gls_pickup_point: { id: "x", type } },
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

  it("Packeta Z-BOX, Z-Pont és ismeretlen Foxpost-változat: semleges (az adatból nem dönthető el)", () => {
    for (const v of ["FOXPOST Z-BOX", "Packeta Z-Pont", "", "Valami"])
      expect(utanvetAlcim(fox(v), hu), v).toBe("Fizetés átvételkor.")
  })

  it("GLS: a pont típusa dönt (automata: csak kártya; csomagpont: készpénz vagy kártya); típus nélkül semleges", () => {
    expect(utanvetAlcim(gls("parcel-locker"), hu)).toBe(
      "Fizetés bankkártyával átvételkor a GLS automatánál.",
    )
    expect(utanvetAlcim(gls("parcel-shop"), hu)).toBe(
      "Fizetés készpénzzel vagy bankkártyával átvételkor a GLS csomagpontban.",
    )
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
