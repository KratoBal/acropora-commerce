import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ addToCart: vi.fn(), kosarValtozott: vi.fn() }))
vi.mock("@lib/data/cart", () => ({ addToCart: adat.addToCart }))
vi.mock("@modules/layout/components/kosar-allapot/kosar-esemeny", () => ({
  kosarValtozott: adat.kosarValtozott,
}))

import GyorsKosarGomb from "./a2-gyors-kosar-gomb"

beforeEach(() => {
  adat.addToCart.mockReset()
  adat.kosarValtozott.mockReset()
})
afterEach(cleanup)

const gomb = () =>
  render(
    <GyorsKosarGomb
      variantId="v1"
      countryCode="hu"
      rendelesiMaximum={5}
      felirat="Kosárba"
      kesz="Kosárban"
      hibaSzoveg="Most nem sikerült."
      allapotSzoveg="Kosárba téve: Próba termék"
    />,
  )

/**
 * A KARTYA KOSARBA GOMBJA (A v2). MI PIROSIT: ha nem EGY darabot tenne a megadott valtozatbol a megadott orszag kosarara, a rendelesi maximummal; ha siker utan a kosar-allapotot nem jelezne (a fejlec szamlalo
 * nem frissulne); ha a hiba nem a muvelet mondataval jelenne meg, vagy a kosar-jelzes hiba utan is megtortenne; ha a siker utan nem allna vissza az alap felirat; ha dupla kattintas ketszer tenne.
 */
describe("GyorsKosarGomb", () => {
  it("puts one piece of the variant with the order maximum, signals the cart, shows the done label", async () => {
    adat.addToCart.mockResolvedValue({ ok: true })
    gomb()
    fireEvent.click(screen.getByRole("button", { name: "Kosárba" }))
    await waitFor(() =>
      expect(screen.getByTestId("a2-kosarba").textContent).toBe("Kosárban"),
    )
    expect(adat.addToCart).toHaveBeenCalledWith({
      variantId: "v1",
      quantity: 1,
      countryCode: "hu",
      rendelesiMaximum: 5,
    })
    expect(adat.kosarValtozott).toHaveBeenCalledTimes(1)
  })

  it("the operation's own sentence on a refusal, and no cart signal", async () => {
    adat.addToCart.mockResolvedValue({
      ok: false,
      uzenet: "Ennyi nincs raktáron.",
    })
    gomb()
    fireEvent.click(screen.getByTestId("a2-kosarba"))
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Ennyi nincs raktáron.",
    )
    expect(adat.kosarValtozott).not.toHaveBeenCalled()
    expect(screen.getByTestId("a2-kosarba").textContent).toBe("Kosárba")
  })

  it("a thrown error shows the fallback sentence instead of nothing", async () => {
    adat.addToCart.mockRejectedValue(new Error("network"))
    gomb()
    fireEvent.click(screen.getByTestId("a2-kosarba"))
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Most nem sikerült.",
    )
    expect(adat.kosarValtozott).not.toHaveBeenCalled()
    expect(screen.getByTestId("a2-kosarba").textContent).toBe("Kosárba")
  })

  it("a second click while it works does nothing more", async () => {
    let kesz: (v: { ok: true }) => void = () => undefined
    adat.addToCart.mockReturnValue(new Promise((r) => (kesz = r)))
    gomb()
    const g = screen.getByTestId("a2-kosarba")
    fireEvent.click(g)
    fireEvent.click(g)
    expect(adat.addToCart).toHaveBeenCalledTimes(1)
    kesz({ ok: true })
    await waitFor(() => expect(adat.kosarValtozott).toHaveBeenCalledTimes(1))
  })

  /** A KOSARBA TETEL ALLAPOTA (Picasso: `is-done`): zold felulet, feher felirat, es felolvashato (aria-live). MI PIROSIT: ha a kesz allapot is korvonalas maradna; ha a gomb nem jelentene be; ha az alap allapot nem a masodlagos (korvonalas) gomb. */
  it("the added state is green and announced; the idle state is the outline button", async () => {
    adat.addToCart.mockResolvedValue({ ok: true })
    gomb()
    const g = screen.getByTestId("a2-kosarba")
    // a bejelentes NEM a gombon all (a felolvasok a gomb szovegvaltasat nem mindig mondjak ki), hanem kulon, lathatatlan allapotsoron (barracuda 72114)
    expect(g.getAttribute("aria-live")).toBeNull()
    const allapot = screen.getByRole("status")
    expect(allapot.textContent).toBe("")
    expect(g.className).toContain("border-tk-ink")
    expect(g.className).not.toContain("!bg-tk-ok")
    fireEvent.click(g)
    await waitFor(() => expect(g.textContent).toBe("Kosárban"))
    expect(screen.getByRole("status").textContent).toBe(
      "Kosárba téve: Próba termék",
    )
    expect(screen.getByRole("status").className).toContain("sr-only")
    expect(g.className).toContain("!bg-tk-ok")
    expect(g.className).toContain("!text-white")
  })
})
