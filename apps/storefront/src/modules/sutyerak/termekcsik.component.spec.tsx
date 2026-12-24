import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/termek/amin",
}))

import { ablakNyitva, termekcsikHelye } from "@lib/sutyerak/allapot"
import {
  VasarlasKontextus,
  type VasarlasAllapot,
} from "@modules/products/components/vasarlas/kontextus"

import SutyerakTermekcsik from "./termekcsik"

/**
 * MI PIROSIT: egy gomb, ami nem a lapon beallitott darabszamot teszi a kosarba; egy Kosarba gomb nem rendelheto termeken; valasztasnal az ablak nyitva marad es takarja a valasztot;
 * a csik az ablakon kivul is megjelenik.
 */
let hely: HTMLElement
beforeEach(() => {
  vi.useFakeTimers()
  hely = document.body.appendChild(document.createElement("div"))
  termekcsikHelye.legyen(hely)
  ablakNyitva.legyen(true)
})
afterEach(() => {
  cleanup()
  hely.remove()
  termekcsikHelye.legyen(null)
  ablakNyitva.legyen(false)
  document.getElementById("vaz-mennyiseg")?.remove()
  vi.useRealTimers()
})

const hozzaad = vi.fn(async () => true)
const rajzol = (felulir: Partial<VasarlasAllapot> = {}) => {
  hozzaad.mockClear()
  return render(
    <VasarlasKontextus.Provider
      value={
        {
          product: { id: "p1", title: "AMIN", thumbnail: "/amin.jpg" },
          selectedVariant: {
            id: "v1",
            calculated_price: {
              calculated_amount: 29990,
              currency_code: "huf",
            },
          },
          isValidVariant: true,
          quantity: 1,
          isAdding: false,
          kosarVisszajelzes: null,
          disabled: false,
          availability: "KAPHATO",
          masKosaraban: null,
          handleAddToCart: hozzaad,
          ...felulir,
        } as unknown as VasarlasAllapot
      }
    >
      <SutyerakTermekcsik />
    </VasarlasKontextus.Provider>,
  )
}
const szoveg = () => (hely.textContent ?? "").replace(/\s/g, " ")

describe("az Ezt nézed most csík", () => {
  it("az ablakban all: nev, ar, gomb; zart ablaknal sehol", () => {
    const { container } = rajzol()
    expect(szoveg()).toBe("Ezt nézed mostAMIN29 990 FtKosárba")
    expect(container.textContent).toBe("")
    act(() => termekcsikHelye.legyen(null))
    expect(document.body.textContent).toBe("")
  })

  it("a beallitott darabszam arat mutatja, a lap sajat hozzaadasat hivja, es visszajelez", async () => {
    rajzol({ quantity: 3 })
    expect(szoveg()).toContain("3 db · 89 970 Ft")
    await act(async () => {
      fireEvent.click(screen.getByRole("button"))
    })
    expect(hozzaad).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("button").textContent).toBe("Kosárban")
    expect(screen.getByRole("status").textContent).toBe("Kosárba téve: AMIN")
    expect(
      screen.getByRole("link", { name: "Kosár megnyitása" }),
    ).toHaveAttribute("href", "/hu/cart")
    expect(ablakNyitva.most()).toBe(true)
  })

  it("telefonon a kosar megnyitasa bezarja az ablakot, gepen nem", async () => {
    let telefon = false
    vi.stubGlobal("matchMedia", () => ({ matches: telefon }))
    rajzol()
    await act(async () => {
      fireEvent.click(screen.getByRole("button"))
    })
    const kosar = screen.getByRole("link", { name: "Kosár megnyitása" })
    fireEvent.click(kosar)
    expect(ablakNyitva.most()).toBe(true)
    telefon = true
    fireEvent.click(kosar)
    expect(ablakNyitva.most()).toBe(false)
    vi.unstubAllGlobals()
  })

  it("elobb valasztani kell: az ablak bezarul, es csak utana ugrik a valasztohoz", () => {
    const valaszto = document.body.appendChild(document.createElement("div"))
    valaszto.id = "vaz-mennyiseg"
    valaszto.scrollIntoView = vi.fn()
    rajzol({
      selectedVariant: undefined,
      disabled: true,
      availability: "ELFOGYOTT",
    })
    const gomb = screen.getByRole("button")
    expect(gomb.textContent).toBe("Válassz változatot")
    fireEvent.click(gomb)
    expect(ablakNyitva.most()).toBe(false)
    expect(valaszto.scrollIntoView).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(valaszto.scrollIntoView).toHaveBeenCalled()
    expect(hozzaad).not.toHaveBeenCalled()
  })

  it("nem rendelheto vagy ar nelkuli termeknel nincs gomb", () => {
    rajzol({ disabled: true })
    expect(szoveg()).toContain("AMIN")
    expect(screen.queryByRole("button")).toBeNull()
    cleanup()
    rajzol({ selectedVariant: { id: "v1" } as never })
    expect(screen.queryByRole("button")).toBeNull()
  })

  it.each([
    ["elfogyott", { availability: "ELFOGYOTT" }],
    ["eladott egyedi darab", { availability: "ELADVA" }],
    ["mas kosaraban", { masKosaraban: { until: new Date() } }],
  ] as const)(
    "nem kaphato (%s): nincs gomb, a nev es az ar all",
    (_, felulir) => {
      rajzol(felulir)
      expect(szoveg()).toBe("Ezt nézed mostAMIN29 990 Ft")
    },
  )

  it("a csik gombjan allva az Escape bezarja az ablakot, mas billentyu nem", () => {
    rajzol()
    fireEvent.keyDown(screen.getByRole("button"), { key: "Tab" })
    expect(ablakNyitva.most()).toBe(true)
    fireEvent.keyDown(screen.getByRole("button"), { key: "Escape" })
    expect(ablakNyitva.most()).toBe(false)
  })

  it("az elutasitas oka latszik", () => {
    rajzol({
      kosarVisszajelzes: { szoveg: "Legfeljebb 5 darab tehető.", hiba: true },
    })
    expect(screen.getByRole("alert").textContent).toBe(
      "Legfeljebb 5 darab tehető.",
    )
  })
})
