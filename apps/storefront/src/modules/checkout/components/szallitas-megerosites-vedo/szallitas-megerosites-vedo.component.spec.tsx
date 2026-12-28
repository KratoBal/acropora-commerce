import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const replace = vi.fn()
vi.mock("next/navigation", () => ({
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ replace, push: vi.fn() }),
}))

import {
  mentMegerositest,
  torolMegerositesMemoriat,
} from "@lib/util/szallitas-megerosites"

import SzallitasMegerositesVedo from "./index"

beforeEach(() => {
  replace.mockReset()
  window.sessionStorage.clear()
  torolMegerositesMemoriat()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/**
 * A FIZETESI OLDAL VEDOJE (acrobot 75523; a teszten mervekor derult ki, hogy a szallitasi lepes komponense a fizetesi oldalon NINCS ott, ezert annak visszaugrasa sosem futott: a megerositetlen modu kosarral a
 * fizetesi oldal vegig nyitva maradt). MI PIROSIT: ha megerositetlen mod mellett a fizetesi oldal nem ugrik a szallitasi lepesre; ha megerositett mod mellett is ugrik (a vevot nem zaklatjuk); ha egy MASIK mod vagy
 * kosar megerositese elég; ha mod nelkul (ajandekkartya) ugrik; ha tiltott bongeszo-taroloval a vevo sajat valasztasa utan is visszadobna (a vasarlas nem lehetseges).
 */
describe("a fizetési oldal védője", () => {
  it("an unconfirmed method sends the page back to the delivery step", () => {
    render(
      <SzallitasMegerositesVedo
        kosarTetelek=""
        kosarId="cart_1"
        kosarMod="so_gls"
      />,
    )
    expect(replace).toHaveBeenCalledWith("/hu/checkout?step=delivery", {
      scroll: false,
    })
  })

  it("a method confirmed for a DIFFERENT set of items sends the page back (the cart changed after the choice)", () => {
    mentMegerositest(window.sessionStorage, "cart_1", "so_gls", "li_a:1")
    render(
      <SzallitasMegerositesVedo
        kosarTetelek="li_b:1"
        kosarId="cart_1"
        kosarMod="so_gls"
      />,
    )
    expect(replace).toHaveBeenCalledTimes(1)
  })

  it("a confirmed method leaves the page alone", () => {
    mentMegerositest(window.sessionStorage, "cart_1", "so_gls", "")
    render(
      <SzallitasMegerositesVedo
        kosarTetelek=""
        kosarId="cart_1"
        kosarMod="so_gls"
      />,
    )
    expect(replace).not.toHaveBeenCalled()
  })

  it("the confirmation of another method or another cart does not count", () => {
    mentMegerositest(window.sessionStorage, "cart_1", "so_masik", "")
    render(
      <SzallitasMegerositesVedo
        kosarTetelek=""
        kosarId="cart_1"
        kosarMod="so_gls"
      />,
    )
    expect(replace).toHaveBeenCalledTimes(1)
    cleanup()
    replace.mockReset()
    window.sessionStorage.clear()
    mentMegerositest(window.sessionStorage, "cart_2", "so_gls", "")
    render(
      <SzallitasMegerositesVedo
        kosarTetelek=""
        kosarId="cart_1"
        kosarMod="so_gls"
      />,
    )
    expect(replace).toHaveBeenCalledTimes(1)
  })

  it("a cart with no shipping method (a gift card) is left alone", () => {
    render(
      <SzallitasMegerositesVedo
        kosarTetelek=""
        kosarId="cart_1"
        kosarMod={null}
      />,
    )
    expect(replace).not.toHaveBeenCalled()
  })

  it("with a browser that forbids site data the visitor's own choice (kept in memory) leaves the page alone", () => {
    const dobo = {
      getItem: () => {
        throw new Error("tiltott")
      },
      setItem: () => {
        throw new Error("tiltott")
      },
      removeItem: () => {},
    }
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(dobo.getItem)
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(dobo.setItem)
    mentMegerositest(dobo, "cart_1", "so_gls", "")
    render(
      <SzallitasMegerositesVedo
        kosarTetelek=""
        kosarId="cart_1"
        kosarMod="so_gls"
      />,
    )
    expect(replace).not.toHaveBeenCalled()
  })

  // card 125456f5: a checkout already open without a number (or one opened by its address) goes back to the step that has the field
  it("a confirmed method with no usable phone number sends the page back to the delivery step", () => {
    mentMegerositest(window.sessionStorage, "cart_1", "so_gls", "")
    render(
      <SzallitasMegerositesVedo
        kosarTetelek=""
        kosarId="cart_1"
        kosarMod="so_gls"
        telefonHianyzik
      />,
    )
    expect(replace).toHaveBeenCalledWith("/hu/checkout?step=delivery", {
      scroll: false,
    })
  })
})
