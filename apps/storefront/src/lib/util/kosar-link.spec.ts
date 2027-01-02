import { describe, expect, it } from "vitest"

import { KOSAR_LINK_LEZART, kosarLinkHiba, kosarLinkValasz } from "./kosar-link"

describe("telefonos kosár linkje", () => {
  it.each([
    ["1111", { postal_code: "1111" }],
    [" 1111 ", { postal_code: "1111" }],
    ["06 30 111 2222", { phone: "06 30 111 2222" }],
    ["11111", { phone: "11111" }],
  ])("a beírt %s", (beirt, valasz) => {
    expect(kosarLinkValasz(beirt)).toEqual(valasz)
  })

  it.each([
    [409, "staff_link_contact_mismatch", "phoneCart.mismatch"],
    [409, "staff_link_locked", "phoneCart.locked"],
    [409, "staff_link_expired", "phoneCart.expired"],
    [409, "staff_link_superseded", "phoneCart.superseded"],
    [409, "staff_link_completed", "phoneCart.completed"],
    [404, undefined, "phoneCart.notFound"],
    [429, undefined, "phoneCart.tooMany"],
    [500, undefined, "phoneCart.failed"],
    [409, "ismeretlen", "phoneCart.failed"],
    [409, "refused", "phoneCart.failed"],
    [400, undefined, "phoneCart.failed"],
  ])("%s %s: %s", (allapot, kod, kulcs) => {
    expect(kosarLinkHiba(allapot, kod)).toBe(kulcs)
  })

  it("a nem egyező adat és a korlát után a vevő újra próbálhatja", () => {
    for (const kulcs of [
      "phoneCart.mismatch",
      "phoneCart.tooMany",
      "phoneCart.failed",
    ] as const)
      expect(KOSAR_LINK_LEZART.has(kulcs)).toBe(false)
  })
})
