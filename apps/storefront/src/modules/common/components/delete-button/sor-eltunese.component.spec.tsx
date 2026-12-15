import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const torles = vi.fn()
vi.mock("@lib/data/cart", () => ({
  deleteLineItem: (id: string) => torles(id),
}))
vi.mock("@modules/layout/components/kosar-allapot/kosar-esemeny", () => ({
  kosarValtozott: () => undefined,
}))

import { A2Provider } from "@modules/common/a2-context"

import DeleteButton from "./index"

const redukalt = (igen: boolean) =>
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((q: string) => ({
      matches: igen && q.includes("reduced-motion"),
    })),
  )

beforeEach(() => {
  torles.mockReset()
  redukalt(false)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const rajzol = (a2 = true) =>
  render(
    <A2Provider ertek={a2}>
      <table>
        <tbody>
          <tr data-testid="product-row">
            <td>
              <DeleteButton id="li_1" data-testid="torles">
                Törlés
              </DeleteButton>
            </td>
          </tr>
        </tbody>
      </table>
    </A2Provider>,
  )

/**
 * A KOSARSOR TORLESE (Picasso Mozgas): a sor elhalvanyul es 12 px-et balra csuszik, mielott a kosar adata kiveszi; hibanal visszaall; csokkentett mozgasnal nem mozog. MI PIROSIT: ha a sor nem kap mozgast; ha nem 12 px / nem
 * `opacity`+`transform`; ha hibanal elfogyatott marad; ha csokkentett mozgasnal is mozog; ha a torles maga nem hivodik.
 */
describe("a kosarsor eltunese torleskor", () => {
  it("fades and slides the row 12 px left while the delete runs", async () => {
    let kesz!: () => void
    torles.mockReturnValue(new Promise<void>((f) => (kesz = f)))
    rajzol()
    fireEvent.click(screen.getByTestId("torles"))
    const sor = screen.getByTestId("product-row")
    expect(sor.style.opacity).toBe("0")
    expect(sor.style.transform).toBe("translateX(-12px)")
    expect(sor.style.transition).toContain("var(--dur-base)")
    expect(torles).toHaveBeenCalledWith("li_1")
    await act(async () => kesz())
  })

  it("a failed delete puts the row back", async () => {
    torles.mockRejectedValue(new Error("nem sikerult"))
    rajzol()
    await act(async () => {
      fireEvent.click(screen.getByTestId("torles"))
    })
    const sor = screen.getByTestId("product-row")
    expect(sor.style.opacity).toBe("")
    expect(sor.style.transform).toBe("")
  })

  // a regi oldal sora VALTOZATLAN (barracuda 73244): a kapcsolo nelkul a sor stilusa erintetlen, a torles ugyanugy fut
  it("without the A v2 switch the row style is untouched and the delete still runs", async () => {
    torles.mockResolvedValue(undefined)
    rajzol(false)
    await act(async () => {
      fireEvent.click(screen.getByTestId("torles"))
    })
    const sor = screen.getByTestId("product-row")
    expect(sor.style.opacity).toBe("")
    expect(sor.style.transform).toBe("")
    expect(sor.style.transition).toBe("")
    expect(torles).toHaveBeenCalledWith("li_1")
  })

  it("reduced motion: the row does not move, the delete still runs", async () => {
    redukalt(true)
    torles.mockResolvedValue(undefined)
    rajzol()
    await act(async () => {
      fireEvent.click(screen.getByTestId("torles"))
    })
    const sor = screen.getByTestId("product-row")
    expect(sor.style.opacity).toBe("")
    expect(sor.style.transform).toBe("")
    expect(torles).toHaveBeenCalledTimes(1)
  })
})
