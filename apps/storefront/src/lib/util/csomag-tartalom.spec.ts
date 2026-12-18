import { describe, expect, it } from "vitest"

import { CSOMAG_HATAR, CSOMAG_KULCS, csomagOsszetevok } from "./csomag-tartalom"

/**
 * A CSOMAG TARTALMA A METAADATBOL. MI PIROSIT: ha a kulcs nem az, amit az OS ír (`unas_package_components`); ha a sorrend megfordul
 * (a doboz a UNAS sorrendjét mutatja); ha egy rossz alakú pár találgatott értéket ad; ha az ismétlődő azonosító kétszer áll; ha a
 * határ nem vág.
 */
describe("a csomag tartalma a metaadatból", () => {
  it("az OS kulcsán olvas, és a UNAS sorrendjét tartja", () => {
    expect(CSOMAG_KULCS).toBe("unas_package_components")
    expect(
      csomagOsszetevok({ [CSOMAG_KULCS]: "prod_B:2,prod_A:1,prod_C:12" }),
    ).toEqual([
      { id: "prod_B", qty: 2 },
      { id: "prod_A", qty: 1 },
      { id: "prod_C", qty: 12 },
    ])
  })

  it("nincs kulcs vagy nem szöveg: üres lista", () => {
    expect(csomagOsszetevok(null)).toEqual([])
    expect(csomagOsszetevok({})).toEqual([])
    expect(csomagOsszetevok({ [CSOMAG_KULCS]: 5 })).toEqual([])
    expect(csomagOsszetevok({ [CSOMAG_KULCS]: "" })).toEqual([])
  })

  it("a rossz alakú párt eldobja, nem találgat", () => {
    expect(
      csomagOsszetevok({
        [CSOMAG_KULCS]:
          "prod_A,prod_B:0,prod_C:1.5,:2,xyz_D:1,prod_E:-1,prod_F:10000,prod_G:3",
      }),
    ).toEqual([{ id: "prod_G", qty: 3 }])
  })

  it("az ismétlődő azonosító egyszer áll, az első sor számít", () => {
    expect(
      csomagOsszetevok({ [CSOMAG_KULCS]: "prod_A:2,prod_A:5, prod_B:1" }),
    ).toEqual([
      { id: "prod_A", qty: 2 },
      { id: "prod_B", qty: 1 },
    ])
  })

  it("a határnál vág", () => {
    const sok = Array.from(
      { length: CSOMAG_HATAR + 5 },
      (_, i) => `prod_${i}:1`,
    )
    expect(csomagOsszetevok({ [CSOMAG_KULCS]: sok.join(",") })).toHaveLength(
      CSOMAG_HATAR,
    )
  })
})
