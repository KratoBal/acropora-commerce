import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/termek/proba",
}))

import { A2Provider } from "@modules/common/a2-context"
import {
  VasarlasKontextus,
  type VasarlasAllapot,
} from "@modules/products/components/vasarlas/kontextus"

import SavVasarlas from "./ragados-vasarlas"

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const ALLAPOT = (felulir: Partial<VasarlasAllapot> = {}): VasarlasAllapot =>
  ({
    product: { id: "p1", title: "Hanna HI780-25 pH reagens" },
    selectedVariant: {
      id: "v1",
      calculated_price: { calculated_amount: 10500, currency_code: "huf" },
    },
    isValidVariant: true,
    quantity: 1,
    isAdding: false,
    kosarVisszajelzes: null,
    disabled: false,
    handleAddToCart: vi.fn(async () => true),
    ...felulir,
  }) as unknown as VasarlasAllapot

const rajzol = (allapot: VasarlasAllapot | null) =>
  render(
    <A2Provider ertek>
      <VasarlasKontextus.Provider value={allapot}>
        <SavVasarlas
          nev="Hanna HI780-25 pH reagens"
          egysegAr={<span data-testid="egysegar">10 500 Ft</span>}
        />
      </VasarlasKontextus.Provider>
    </A2Provider>,
  )

const szoveg = (e: HTMLElement) => (e.textContent ?? "").replace(/ /g, " ")

/**
 * A RAGADOS SAV IGAZMONDO (Picasso 73193/73200): a termek neve, a MENNYISEGRE szamolt ar, a "Kosarba" valodi hozzaadas ugyanazzal a hivassal, "Válassz változatot" valtozat nelkul, es a visszajelzes a SAVBAN: zold
 * "Kosárban" 1,4 mp-ig, a "Kosár megnyitása" link marad, lathatatlan allapotsor, hibanal piros sor. MI PIROSIT: ha a gomb ujra csak gorget; ha az ar nem a mennyisegre szamol; ha valtozat nelkul kosarba tenne;
 * ha a siker utan nincs zold allapot / link / allapotsor; ha az elutasitas is zold lenne; ha a hibasor hianyzik; ha a zold nem tunik el 1,4 mp utan; provider nelkul nem a regi horgony.
 */
describe("a ragadós sáv vásárlása", () => {
  it("without the purchase state: the old anchor to the quantity box", () => {
    rajzol(null)
    const gomb = screen.getByTestId("ragados-sav-ugras")
    expect(gomb.tagName).toBe("A")
    expect(gomb.getAttribute("href")).toBe("#vaz-mennyiseg")
  })

  it("shows the product name and, for one piece, the page's own unit price", () => {
    rajzol(ALLAPOT())
    expect(screen.getByTestId("ragados-sav-cimke").textContent).toBe(
      "Hanna HI780-25 pH reagens",
    )
    expect(screen.getByTestId("egysegar")).toBeInTheDocument()
    expect(screen.queryByTestId("ragados-sav-osszeg")).toBeNull()
    expect(screen.getByTestId("ragados-sav-ugras").textContent).toBe("Kosárba")
  })

  it("prices the chosen quantity: '3 db · 31 500 Ft'", () => {
    rajzol(ALLAPOT({ quantity: 3 }))
    expect(szoveg(screen.getByTestId("ragados-sav-osszeg"))).toBe(
      "3 db · 31 500 Ft",
    )
    expect(screen.queryByTestId("egysegar")).toBeNull()
  })

  it("a product sold by ml says ml, not db", () => {
    rajzol(
      ALLAPOT({
        product: { id: "p1", metadata: { unas_unit: "ml" } } as never,
        quantity: 10,
      }),
    )
    const sor = szoveg(screen.getByTestId("ragados-sav-osszeg"))
    expect(sor).toContain("10 ml · ")
    expect(sor).not.toContain("db")
  })

  it("a chosen variant without a price: the button is disabled, says so and adds nothing", () => {
    const hozzaad = vi.fn(async () => true)
    rajzol(
      ALLAPOT({
        selectedVariant: { id: "v1" } as never,
        handleAddToCart: hozzaad,
      }),
    )
    const gomb = screen.getByTestId("ragados-sav-ugras")
    expect(gomb).toBeDisabled()
    expect(gomb.textContent).toBe("Jelenleg nem rendelhető")
    fireEvent.click(gomb)
    expect(hozzaad).not.toHaveBeenCalled()
  })

  it("without a chosen variant: 'Válassz változatot', scrolls to the chooser and adds nothing", () => {
    const allapot = ALLAPOT({ selectedVariant: undefined })
    const gorget = vi.fn()
    const fokusz = vi.fn()
    vi.spyOn(document, "getElementById").mockReturnValue({
      scrollIntoView: gorget,
      querySelector: () => ({ focus: fokusz }),
    } as unknown as HTMLElement)
    rajzol(allapot)
    const gomb = screen.getByTestId("ragados-sav-ugras")
    expect(gomb.textContent).toBe("Válassz változatot")
    fireEvent.click(gomb)
    expect(gorget).toHaveBeenCalled()
    // a fokusz is a valasztohoz megy (gorgetes nelkul: azt a scrollIntoView mar elintezte)
    expect(fokusz).toHaveBeenCalledWith({ preventScroll: true })
    expect(allapot.handleAddToCart).not.toHaveBeenCalled()
  })

  it("adds the chosen variant and quantity through the page's own add, then shows 'Kosárban' (green, 1.4 s), keeps the open-cart link and announces it", async () => {
    const allapot = ALLAPOT({ quantity: 3 })
    rajzol(allapot)
    await act(async () => {
      fireEvent.click(screen.getByTestId("ragados-sav-ugras"))
    })
    expect(allapot.handleAddToCart).toHaveBeenCalledTimes(1)
    const gomb = screen.getByTestId("ragados-sav-ugras")
    expect(gomb.textContent).toBe("Kosárban")
    expect(gomb.className.split(" ")).toContain("!bg-tk-ok")
    expect(screen.getByTestId("ragados-sav-allapot").textContent).toBe(
      "Kosárba téve: Hanna HI780-25 pH reagens",
    )
    const link = screen.getByTestId("ragados-sav-kosar-link")
    expect(link.textContent).toBe("Kosár megnyitása")
    expect(link.getAttribute("href")).toContain("/cart")
    // a koppintasi terulet 44 px-re no (a lathato szoveg kicsi marad)
    expect(link.className).toContain("before:-inset-y-[14px]")
    // a levagas (overflow hidden) NEM ugyanazon az elemen all, mint a nagyito `before` (kulonben levagna: barracuda 73212)
    expect(link.className.split(" ")).not.toContain("truncate")
    expect(link.firstElementChild?.className).toContain("truncate")
    act(() => {
      vi.advanceTimersByTime(1400)
    })
    expect(screen.getByTestId("ragados-sav-ugras").textContent).toBe("Kosárba")
    expect(screen.getByTestId("ragados-sav-ugras").className).not.toContain(
      "!bg-tk-ok",
    )
    // a link a hozzaadas UTAN is marad (a vevo meg tehet hozza)
    expect(screen.getByTestId("ragados-sav-kosar-link")).toBeInTheDocument()
  })

  it("a refusal is not green and shows a one-line red message that stays", async () => {
    const allapot = ALLAPOT({
      handleAddToCart: vi.fn(async () => false),
      kosarVisszajelzes: { szoveg: "Legfeljebb 5 darab tehető.", hiba: true },
    })
    rajzol(allapot)
    await act(async () => {
      fireEvent.click(screen.getByTestId("ragados-sav-ugras"))
    })
    expect(screen.getByTestId("ragados-sav-ugras").textContent).toBe("Kosárba")
    expect(screen.queryByTestId("ragados-sav-kosar-link")).toBeNull()
    const hiba = screen.getByTestId("ragados-sav-hiba")
    expect(hiba.textContent).toBe("Legfeljebb 5 darab tehető.")
    expect(hiba.getAttribute("role")).toBe("alert")
  })
})
