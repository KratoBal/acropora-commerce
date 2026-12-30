import { translator } from "@lib/i18n/dictionary"
import { modNevekANyelven } from "@lib/util/mod-nevek"
import { describe, expect, it } from "vitest"

/*
  CARD acf45cd3: an English buyer read "GLS házhozszállítás". WHAT TURNS THIS RED: a bound method keeping its Hungarian name; an
  unbound one losing its own; a translated store pickup no longer recognisable as one (the confirmation reads it off the name).
*/
const rendeles = {
  id: "order_1",
  shipping_methods: [
    { name: "GLS házhozszállítás", shipping_option_id: "so_gls" },
    { name: "Személyes átvétel", shipping_option_id: "so_bolt" },
    { name: "Ismeretlen mód", shipping_option_id: "so_x" },
    { name: "Foxpost csomagpont", shipping_option_id: "so_fox" },
  ],
}
const nevek = {
  kulcsok: {
    so_gls: "checkoutShipping.modeGlsHome",
    so_bolt: "checkoutShipping.storePickup",
  },
  nevek: { so_fox: "FOXPOST" },
}

describe("modNevekANyelven", () => {
  it("a kötött módokat a lap nyelvén nevezi meg, a többit nem bántja", () => {
    const t = translator("en")
    const [gls, bolt, masik, fox] = modNevekANyelven(rendeles, nevek, t)
      .shipping_methods as { name?: string | null; bolti_atvetel?: boolean }[]
    expect(gls!.name).toBe("GLS home delivery")
    expect(gls!.bolti_atvetel).toBeUndefined()
    expect(bolt!.name).toBe(t("checkoutShipping.storePickup"))
    expect(bolt!.bolti_atvetel).toBe(true)
    expect(masik!.name).toBe("Ismeretlen mód")
    // measured on the test shop: an English summary read "Foxpost csomagpont"
    expect(fox!.name).toBe("FOXPOST")
  })

  it("kulcsok nélkül (magyar lap, vagy néma bolt) semmi nem változik", () => {
    const ures = { kulcsok: {}, nevek: {} }
    expect(modNevekANyelven(rendeles, ures, translator("hu"))).toEqual(rendeles)
  })
})
