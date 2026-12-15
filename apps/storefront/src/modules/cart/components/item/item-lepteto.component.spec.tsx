import { HttpTypes } from "@medusajs/types"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const updateLineItem = vi.fn()

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
vi.mock("@lib/data/cart", () => ({
  updateLineItem: (...args: unknown[]) => updateLineItem(...args),
  deleteLineItem: vi.fn(async () => undefined),
}))

import { A2Provider } from "@modules/common/a2-context"

import Item from "./index"

beforeEach(() => updateLineItem.mockReset().mockResolvedValue({ ok: true }))
afterEach(cleanup)

const sor = (quantity: number, metadata: Record<string, unknown> = {}) =>
  ({
    id: "item-1",
    quantity,
    product_title: "Próba termék",
    title: "Próba",
    product_handle: "proba-termek",
    thumbnail: null,
    total: 1000 * quantity,
    original_total: 1000 * quantity,
    variant: {
      id: "variant-1",
      title: "Próba",
      product: { id: "prod-1", metadata, images: [] },
    },
  }) as unknown as HttpTypes.StoreCartLineItem

const rajzol = (item: HttpTypes.StoreCartLineItem, a2 = true) =>
  render(
    <A2Provider ertek={a2}>
      <table>
        <tbody>
          <Item item={item} type="full" currencyCode="huf" />
        </tbody>
      </table>
    </A2Provider>,
  )

/**
 * A KOSARSOR LEPTETOJE (A v2, Picasso kosar.html): a mennyiseg-legordulo helyett − / + gombok, UGYANABBOL a listabol (a termek minimuma, lepeskozze, rendelesi maximuma), mint a legordulo opcioi; a kapcsolo nelkul a regi
 * legordulo marad. MI PIROSIT: ha a kapcsolo nelkul is leptetot kapunk; ha a legordulo az A v2-ben is megmarad; ha a + / − nem a kovetkezo / elozo ertekre lep; ha a minimumon a − nem tiltott (a minimum ala vinne); ha a lista
 * vegen a + nem tiltott; ha frissites kozben a gombok nyomhatok (dupla lepes); ha az elutasitott valtoztatas hibaja nem latszik.
 */
describe("a kosarsor leptetoje", () => {
  it("without the switch the old select stays and there is no stepper", () => {
    rajzol(sor(2), false)
    expect(screen.getByTestId("product-select-button")).toBeInTheDocument()
    expect(screen.queryByTestId("product-lepteto")).toBeNull()
  })

  /*
    A TELEFONOS ELRENDEZES (Picasso 73268): a nev a teljes szelessegen (kep + nev, legfeljebb 3 sor), alatta egy sorban a lepteto + Torles es jobbra a sorosszeg; az egysegar csak mennyiseg > 1-nel. A regi sor valtozatlan.
  */
  it("on a phone the name spans the width (3 lines) and the price sits beside the stepper; the unit price only above one piece", () => {
    const { unmount } = rajzol(sor(1))
    expect(screen.getByTestId("product-title").className).toContain(
      "line-clamp-3",
    )
    expect(
      screen.getByTestId("product-title").closest("td")!.className,
    ).toContain("col-span-2")
    expect(
      screen.getByTestId("product-price").closest("td")!.className,
    ).toContain("row-start-2")
    // a lepteto sor a teljes szelessegen (a kep ALATT kezdodik), kulonben a Torles a sorosszegre logna (merve 390-en)
    expect(
      screen.getByTestId("product-lepteto").closest("td")!.className,
    ).toContain("col-start-1")
    expect(screen.queryByTestId("product-unit-price-mobile")).toBeNull()
    unmount()
    rajzol(sor(3))
    expect(screen.getByTestId("product-unit-price-mobile")).toBeInTheDocument()
  })

  it("without the switch the row layout is unchanged", () => {
    rajzol(sor(1), false)
    expect(screen.getByTestId("product-title").className).not.toContain(
      "line-clamp",
    )
    expect(
      screen.getByTestId("product-price").closest("td")!.className,
    ).not.toContain("row-start-2")
    expect(screen.getByTestId("product-unit-price-mobile")).toBeInTheDocument()
  })

  it("with the switch a stepper replaces the select, showing the quantity", () => {
    rajzol(sor(3))
    expect(screen.queryByTestId("product-select-button")).toBeNull()
    expect(screen.getByTestId("product-lepteto-ertek").textContent).toBe("3")
  })

  it("+ and − step to the next and previous quantity", async () => {
    rajzol(sor(3))
    await act(async () => {
      fireEvent.click(screen.getByTestId("product-lepteto-novel"))
    })
    expect(updateLineItem).toHaveBeenLastCalledWith({
      lineId: "item-1",
      quantity: 4,
    })
    await act(async () => {
      fireEvent.click(screen.getByTestId("product-lepteto-csokkent"))
    })
    expect(updateLineItem).toHaveBeenLastCalledWith({
      lineId: "item-1",
      quantity: 2,
    })
  })

  it("at the minimum the − is disabled (the cart never goes below it)", () => {
    rajzol(sor(1))
    expect(screen.getByTestId("product-lepteto-csokkent")).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    expect(screen.getByTestId("product-lepteto-novel")).not.toHaveAttribute(
      "aria-disabled",
      "true",
    )
  })

  it("the product's own step and minimum rule: minimum 10, step 5", async () => {
    rajzol(
      sor(10, {
        unas_minimum_order_quantity: 10,
        unas_order_quantity_step: 5,
      }),
    )
    expect(screen.getByTestId("product-lepteto-csokkent")).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    await act(async () => {
      fireEvent.click(screen.getByTestId("product-lepteto-novel"))
    })
    expect(updateLineItem).toHaveBeenLastCalledWith({
      lineId: "item-1",
      quantity: 15,
    })
  })

  it("at the end of the offered list the + is disabled", () => {
    rajzol(sor(10))
    expect(screen.getByTestId("product-lepteto-novel")).toHaveAttribute(
      "aria-disabled",
      "true",
    )
  })

  /*
    A FOKUSZ MARAD (barracuda 73267): a frissites alatti tiltas `aria-disabled`, nem `disabled`; a fokuszalt + gomb a lepes alatt es utan is a fokuszban marad, a tiltott gomb kattintasa nem lep.
  */
  it("keeps the focus on the + button through an update, and a click while updating does nothing", async () => {
    let kesz!: (v: unknown) => void
    updateLineItem.mockReturnValueOnce(new Promise((f) => (kesz = f)))
    rajzol(sor(2))
    const novel = screen.getByTestId("product-lepteto-novel")
    novel.focus()
    expect(document.activeElement).toBe(novel)
    fireEvent.click(novel)
    expect(novel).toHaveAttribute("aria-disabled", "true")
    expect(document.activeElement).toBe(novel)
    fireEvent.click(novel)
    expect(updateLineItem).toHaveBeenCalledTimes(1)
    await act(async () => kesz({ ok: true }))
    expect(novel).toHaveAttribute("aria-disabled", "false")
    expect(document.activeElement).toBe(novel)
  })

  it("a refused change shows its message and the buttons are disabled while the row updates", async () => {
    let kesz!: (v: unknown) => void
    updateLineItem.mockReturnValueOnce(new Promise((f) => (kesz = f)))
    rajzol(sor(2))
    fireEvent.click(screen.getByTestId("product-lepteto-novel"))
    expect(screen.getByTestId("product-lepteto-novel")).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    expect(screen.getByTestId("product-lepteto-csokkent")).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    await act(async () => kesz({ ok: false, uzenet: "Legfeljebb 5 darab." }))
    expect(screen.getByTestId("product-error-message").textContent).toContain(
      "Legfeljebb 5 darab.",
    )
    expect(screen.getByTestId("product-lepteto-novel")).not.toHaveAttribute(
      "aria-disabled",
      "true",
    )
  })
})
