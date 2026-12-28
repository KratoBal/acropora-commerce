import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { szerverFa } from "@lib/teszt/szerver-fa"

const osztalyValasz = vi.hoisted(() => vi.fn())
vi.mock("@lib/data/product-shipping", () => ({
  szallitasiOsztalyValasz: osztalyValasz,
}))

import SplitNotice from "./split-notice"

beforeEach(() => {
  osztalyValasz.mockReset()
  osztalyValasz.mockResolvedValue({ vegyesKosarKartya: true })
})
afterEach(() => cleanup())

/**
 * A KÉT RENDELÉS SÁVJA (P4-2). MI PIROSIT: ha nem mondja ki a két rendelést;
 * ha nem nevezi meg a bolti tételt; ha rejtve is megjelenik.
 */
describe("a két rendelés sávja", () => {
  it("kimondja a két rendelést, és megnevezi a bolti tételt", async () => {
    render(
      await szerverFa(
        <SplitNotice countryCode="hu" lines={["Mithrax tarisznyarák"]} />,
      ),
    )
    expect(screen.getByTestId("split-notice-lead").textContent).toBe(
      "Az élő állat miatt két rendelésed keletkezik.",
    )
    expect(screen.getByTestId("split-notice-lines").textContent).toBe(
      "Mithrax tarisznyarák · a boltban veszed át",
    )
  })

  /**
   * A FIZETÉS MONDATA A VÁLASZTOTT MÓD SZERINT (acrobot 26682; emlék 1933).
   * MI PIROSIT: ha kártyánál azt mondaná, hogy az élő állatot a boltban
   * fizeted (ott egy fizetés viszi a kettőt); ha utánvétnél egy fizetést
   * ígérne; ha választott mód nélkül csak az egyik utat írná le.
   */
  it("a fizetés mondata a választott mód szerint", async () => {
    const { rerender } = render(
      await szerverFa(
        <SplitNotice countryCode="hu" lines={["Mithrax"]} fizetes="kartya" />,
      ),
    )
    expect(screen.getByTestId("split-notice-payment").textContent).toBe(
      "Kártyás fizetésnél a két rendelést egy fizetéssel rendezed.",
    )
    rerender(
      await szerverFa(
        <SplitNotice countryCode="hu" lines={["Mithrax"]} fizetes="utanvet" />,
      ),
    )
    expect(screen.getByTestId("split-notice-payment").textContent).toBe(
      "Utánvétnél a kiszállított rendelést a csomag átvételekor fizeted, az élő állatot a boltban.",
    )
    rerender(
      await szerverFa(<SplitNotice countryCode="hu" lines={["Mithrax"]} />),
    )
    const nincs = screen.getByTestId("split-notice-payment").textContent ?? ""
    expect(nincs).toContain("egy fizetéssel")
    expect(nincs).toContain("utánvétnél")
  })

  /**
   * THE MIXED-CART CARD SWITCH. WHAT TURNS THIS RED: the notice promising one card payment while the checkout does not offer card to a mixed cart, or when the shop did
   * not say so (no answer, an older backend); the chosen card's own sentence changing with it; the shop asked for a notice nobody sees.
   */
  it.each([
    ["the switch is off", { vegyesKosarKartya: false }],
    ["the backend does not say", { vegyesKosarKartya: null }],
    ["the shop does not answer", null],
  ])(
    "választás előtt nem ígér kártyás fizetést, ha %s",
    async (_nev, valasz) => {
      osztalyValasz.mockResolvedValue(valasz)
      render(
        await szerverFa(<SplitNotice countryCode="hu" lines={["Mithrax"]} />),
      )
      expect(screen.getByTestId("split-notice-payment").textContent).toBe(
        "Utánvétnél a kiszállított rendelést a csomag átvételekor fizeted, az élő állatot a boltban.",
      )
    },
  )

  it("a választott módnál és rejtve nem kérdezi a boltot", async () => {
    render(
      await szerverFa(
        <>
          <SplitNotice countryCode="hu" lines={["a"]} fizetes="kartya" />
          <SplitNotice countryCode="hu" lines={["a"]} visible={false} />
        </>,
      ),
    )
    expect(osztalyValasz).not.toHaveBeenCalled()
  })

  it("a két rendelés ténye és az átvétel helye minden módnál ott áll", async () => {
    render(
      await szerverFa(
        <SplitNotice countryCode="hu" lines={["Mithrax"]} fizetes="kartya" />,
      ),
    )
    const sav = screen.getByTestId("split-notice").textContent ?? ""
    expect(sav).toContain("két rendelés lesz belőle")
    expect(sav).toContain("Az élő állatot a boltban veszed át.")
    expect(sav).not.toContain("ott fizeted")
  })

  it("rejtve nem jelenik meg", async () => {
    render(
      await szerverFa(
        <SplitNotice countryCode="hu" lines={["Mithrax"]} visible={false} />,
      ),
    )
    expect(screen.queryByTestId("split-notice")).toBeNull()
  })
})
