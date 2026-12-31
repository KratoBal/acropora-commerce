import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"
import { Husegpontok } from "./husegpontok"

/** Picasso's F1 to F4. WHAT TURNS IT RED: a state with another state's sentence, or a number that is not the shop's. */
afterEach(cleanup)
const r = { enabled: true, min_points: 100, min_order: 30000, point_value: 1 }
const lap = (egyenleg: Parameters<typeof Husegpontok>[0]["egyenleg"]) =>
  (
    render(<Husegpontok egyenleg={egyenleg} t={translator("hu")} />).container
      .textContent ?? ""
  ).replace(/[\s\u00a0\u202f]+/g, " ")
const SZABALY =
  "1 pont 1 Ft-ot ér. A webshopban 30 000 Ft-os végösszegtől, legalább 100 ponttal válthatod be."

describe("Husegpontok", () => {
  it("F1: points and the rule", () => {
    expect(lap({ balance: 5000, redemption: r })).toBe(
      `Hűségpontjaid5 000 pont${SZABALY}`,
    )
  })
  it("F2: no points yet", () => {
    expect(lap({ balance: 0, redemption: r })).toBe(
      `Hűségpontjaid0 pontA pontjaidat a bolt és a webshop közösen gyűjti. ${SZABALY}`,
    )
  })
  it("F3: cannot be read, no number", () => {
    expect(lap("hiba")).toBe(
      "HűségpontjaidAz egyenleged most nem érhető el. Próbáld újra később.",
    )
  })
  it("F4: the web redemption is off: no place is named, the till may be closed for points too", () => {
    expect(lap({ balance: 5000, redemption: { ...r, enabled: false } })).toBe(
      "Hűségpontjaid5 000 pont1 pont 1 Ft-ot ér. A pontjaidat most nem tudod beváltani, de megmaradnak.",
    )
  })
  it("the web redemption is off and there are no points: none are said to be kept", () => {
    expect(lap({ balance: 0, redemption: { ...r, enabled: false } })).toBe(
      "Hűségpontjaid0 pontA pontjaidat a bolt és a webshop közösen gyűjti. 1 pont 1 Ft-ot ér. Beváltani most még nem tudod.",
    )
  })
})
