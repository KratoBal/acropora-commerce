import { cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const replace = vi.fn()
let lepes = "delivery"
vi.mock("next/navigation", () => ({
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(lepes ? `step=${lepes}` : ""),
}))

import {
  mentCimSzerkeszteset,
  torolCimSzerkesztesMemoriat,
} from "@lib/util/penztar-cim-elovalasztas"

import CimLepesVedo from "./index"

beforeEach(() => {
  window.sessionStorage.clear()
  torolCimSzerkesztesMemoriat()
  replace.mockReset()
  lepes = "delivery"
})
afterEach(cleanup)

/**
 * A CIM-LEPES VEDOJE (barracuda #1138 CHANGES): a kosar lapi gomb a szallitasi lepesre visz, ha a kosaron van cim, a regi (Gipsz) cimmel. MI PIROSIT: ha a belepett, mentett cimes vevo a szallitasi vagy a fizetesi
 * lepesen marad, mielott a cim-lepest elkuldte; ha a cim-lepes elkuldese UTAN (vagy a cim-lepesen, vagy vendegnel, vagy mentett cim nelkul) visszadobna.
 */
describe("a cím-lépés védője", () => {
  it.each(["delivery", "payment"])(
    "a signed-in customer with a saved address who has not sent the address step is sent back from the %s step",
    (l) => {
      lepes = l
      render(<CimLepesVedo kosarId="cart_1" vanMentettCim />)
      expect(replace).toHaveBeenCalledWith("/hu/checkout?step=address", {
        scroll: false,
      })
    },
  )

  it("after the address step was sent for this cart the visitor stays", () => {
    mentCimSzerkeszteset(window.sessionStorage, "cart_1")
    render(<CimLepesVedo kosarId="cart_1" vanMentettCim />)
    expect(replace).not.toHaveBeenCalled()
  })

  it("a send for ANOTHER cart does not count", () => {
    mentCimSzerkeszteset(window.sessionStorage, "cart_2")
    render(<CimLepesVedo kosarId="cart_1" vanMentettCim />)
    expect(replace).toHaveBeenCalledTimes(1)
  })

  it("a guest or a customer without a saved address is left alone", () => {
    render(<CimLepesVedo kosarId="cart_1" vanMentettCim={false} />)
    expect(replace).not.toHaveBeenCalled()
  })

  it("the address step itself (and a bare /checkout) is left alone", () => {
    lepes = "address"
    render(<CimLepesVedo kosarId="cart_1" vanMentettCim />)
    cleanup()
    lepes = ""
    render(<CimLepesVedo kosarId="cart_1" vanMentettCim />)
    expect(replace).not.toHaveBeenCalled()
  })

  it("with a browser that forbids site data the visitor starts at the address step (the safe direction)", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("tiltott")
    })
    render(<CimLepesVedo kosarId="cart_1" vanMentettCim />)
    vi.restoreAllMocks()
    expect(replace).toHaveBeenCalledTimes(1)
  })
})
