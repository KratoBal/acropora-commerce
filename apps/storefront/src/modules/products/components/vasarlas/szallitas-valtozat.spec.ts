import { describe, expect, it } from "vitest"

import { szallitasValtozat, VEGYSZER_KATEGORIAK } from "./szallitas-valtozat"

const termek = (...handles: (string | null)[]) =>
  ({
    categories: handles.map((handle, i) => ({ id: `c${i}`, handle })),
  }) as never

/**
 * A SZALLITAS ES GARANCIA VALTOZATA. MI PIROSIT: ha az elo allat nem kap elo allatos blokkot; ha egy vegyszer-kategoria (a lanc BARMELYIK tagjan) technikai szoveget kap; ha egy kategoria nelkuli vagy ismeretlen termek
 * barmi mast kap, mint a technikait (a jotallas-sor, ami nem ir elo felbontott-csomag szabalyt).
 */
describe("szallitasValtozat", () => {
  it("elo allat: mindig az elo allatos, a kategoriatol fuggetlenul", () => {
    expect(szallitasValtozat(termek("tengeri-so"), true)).toBe("eloAllat")
  })
  it("vegyszer: a lanc barmelyik tagja a listan van (a marka-alkategoria a szulo handle-jen is talalat)", () => {
    for (const handle of VEGYSZER_KATEGORIAK)
      expect(szallitasValtozat(termek("termekek", handle), false)).toBe(
        "vegyszer",
      )
    expect(
      szallitasValtozat(termek("aquaforest-tengeri-so", "tengeri-so"), false),
    ).toBe("vegyszer")
  })
  it("technikai: minden mas, a hianyzo es az ismeretlen kategoria is", () => {
    expect(szallitasValtozat(termek("vilagitastechnika-lampak"), false)).toBe(
      "technikai",
    )
    expect(szallitasValtozat(termek(null), false)).toBe("technikai")
    expect(szallitasValtozat({ categories: [] } as never, false)).toBe(
      "technikai",
    )
    expect(szallitasValtozat(null, false)).toBe("technikai")
  })
})
