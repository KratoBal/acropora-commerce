import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  MEROKOD_ESEMENY,
  type MerokodEsemeny,
} from "@lib/util/merokod-esemenyek"

import {
  MerokodPenztar,
  MerokodTermekNezet,
  MerokodVasarlas,
} from "./merokod-kibocsatok"

const hallgato = vi.fn()
beforeEach(() => {
  hallgato.mockReset()
  window.addEventListener(MEROKOD_ESEMENY, hallgato)
  window.sessionStorage.clear()
})
afterEach(() => {
  window.removeEventListener(MEROKOD_ESEMENY, hallgato)
  cleanup()
})

const e = (
  nev: MerokodEsemeny["nev"],
  tranzakcio?: string,
): MerokodEsemeny => ({
  nev,
  tetelek: [{ id: "SKU-1", name: "Só", price: 1000, quantity: 1 }],
  value: 1000,
  ...(tranzakcio ? { tranzakcio } : {}),
})
const nevek = () =>
  hallgato.mock.calls.map((h) => (h[0] as CustomEvent).detail.nev)

/**
 * A LAPOK OLDALA (dc8cabd2 folytatasa). MI PIROSIT: ha egy esemeny nelkuli (null) oldal barmit jelezne; ha a termeklap ugyanazt a megtekintest ujrarenderelesre ketszer jelezne, vagy az UJ termek nem jelezne;
 * ha a penztar ugyanazon a kosaron lepesenkent (ujranyitasra) tobbszor jelezne begin_checkout-ot, vagy egy MASIK kosar nem; ha a visszaigazolo oldal a rendelest nem jelezne.
 */
describe("MerokodTermekNezet", () => {
  it("says the view once, not on a re-render, and again for another product; null says nothing", () => {
    const { rerender } = render(<MerokodTermekNezet esemeny={e("view_item")} />)
    expect(nevek()).toEqual(["view_item"])
    rerender(<MerokodTermekNezet esemeny={e("view_item")} />)
    expect(nevek()).toEqual(["view_item"])
    rerender(
      <MerokodTermekNezet
        esemeny={{
          ...e("view_item"),
          tetelek: [{ id: "SKU-2", name: "Más", price: 5, quantity: 1 }],
        }}
      />,
    )
    expect(nevek()).toEqual(["view_item", "view_item"])
    cleanup()
    hallgato.mockReset()
    render(<MerokodTermekNezet esemeny={null} />)
    expect(hallgato).not.toHaveBeenCalled()
  })
})

describe("MerokodPenztar", () => {
  it("begins the checkout once per cart and session, even after the page is opened again", () => {
    render(<MerokodPenztar esemeny={e("begin_checkout")} kosar="cart_1" />)
    expect(nevek()).toEqual(["begin_checkout"])
    cleanup()
    render(<MerokodPenztar esemeny={e("begin_checkout")} kosar="cart_1" />)
    expect(nevek()).toEqual(["begin_checkout"])
    cleanup()
    render(<MerokodPenztar esemeny={e("begin_checkout")} kosar="cart_2" />)
    expect(nevek()).toEqual(["begin_checkout", "begin_checkout"])
  })

  it("says nothing without an event or a cart id", () => {
    render(<MerokodPenztar esemeny={null} kosar="cart_1" />)
    render(<MerokodPenztar esemeny={e("begin_checkout")} kosar="" />)
    expect(hallgato).not.toHaveBeenCalled()
  })
})

describe("MerokodVasarlas", () => {
  it("says the purchase with its order number; null says nothing", () => {
    render(<MerokodVasarlas esemeny={e("purchase", "1234")} />)
    expect((hallgato.mock.calls[0]![0] as CustomEvent).detail).toMatchObject({
      nev: "purchase",
      tranzakcio: "1234",
    })
    cleanup()
    hallgato.mockReset()
    render(<MerokodVasarlas esemeny={null} />)
    expect(hallgato).not.toHaveBeenCalled()
  })
})
