import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { VasarlasKontextus } from "@modules/products/components/vasarlas/kontextus"

import KeszletJelzo from "./keszlet-jelzo"

afterEach(cleanup)

type V = {
  id: string
  manage_inventory?: boolean
  allow_backorder?: boolean
  inventory_quantity?: number
  calculated_price?: { calculated_amount: number } | null
}

const jelzo = (
  valtozatok: V[],
  {
    kivalasztott,
    availability = "KAPHATO",
  }: { kivalasztott?: number; availability?: string } = {},
) => {
  // a minta alapbol arazott: az ar nelkuli valtozat kimondja (`calculated_price: null`)
  const arral = valtozatok.map((v) => ({
    calculated_price: { calculated_amount: 1990 },
    ...v,
  }))
  return render(
    <VasarlasKontextus.Provider
      value={
        {
          product: { variants: arral },
          selectedVariant:
            kivalasztott === undefined ? undefined : arral[kivalasztott],
          availability,
        } as never
      }
    >
      <KeszletJelzo />
    </VasarlasKontextus.Provider>,
  )
}

const allapot = () => screen.queryByTestId("a2-keszlet")

/**
 * A KESZLET-JELZO AZ A V2 TERMEKLAPON (Balazs 2026-12-13, szabaly: emlek 982). MI PIROSIT: ha pozitiv keszleten nem "Raktaron" allna (zold); ha a nulla keszlet, de rendelheto termek "Raktaron" lenne;
 * ha a darabszam ott is megjelenne, ahol a bolt szabalya (`scarcityCountOf`: hatralek tiltva) nem engedi; ha a kivalasztott valtozat helyett masik valtozat dontene; ha a nem kezelt keszletu termek
 * "Raktaron" lenne; ha a nem megveheto termek "Raktaron"/"Rendelheto" lenne; ha provider nelkul hibat dobna.
 */
describe("a készlet-jelző", () => {
  it("ár nélkül ugyanazt mondja, mint a gomb, akkor is, ha van készlet vagy rendelhető; árral nem", () => {
    for (const v of [
      { id: "a", manage_inventory: false },
      { id: "a", manage_inventory: true, inventory_quantity: 3 },
      { id: "a", manage_inventory: true, allow_backorder: true },
    ]) {
      jelzo([{ ...v, calculated_price: null }], { kivalasztott: 0 })
      expect(allapot()!.getAttribute("data-allapot")).toBe("nincs-ar")
      expect(allapot()!.textContent).toBe("Jelenleg nem rendelhető")
      cleanup()
      jelzo([v], { kivalasztott: 0 })
      expect(allapot()!.getAttribute("data-allapot")).not.toBe("nincs-ar")
      cleanup()
    }
  })

  it("pozitív készlet: zöld, Raktáron (számot csak ott mond, ahol a bolt szabálya engedi)", () => {
    jelzo([
      {
        id: "a",
        manage_inventory: true,
        allow_backorder: true,
        inventory_quantity: 4,
      },
    ])
    expect(allapot()!.getAttribute("data-allapot")).toBe("raktaron")
    expect(allapot()!.textContent).toBe("Raktáron")
    expect(allapot()!.querySelector("span")!.className).toContain("bg-tk-ok")
  })

  it("pozitív készlet, hátralék tiltva és kiválasztott változat: Raktáron – N db", () => {
    jelzo(
      [
        {
          id: "a",
          manage_inventory: true,
          allow_backorder: false,
          inventory_quantity: 3,
        },
      ],
      { kivalasztott: 0 },
    )
    expect(allapot()!.textContent).toBe("Raktáron – 3 db")
  })

  it("nulla készlet, de rendelhető (hátralék engedve): nem zöld és NEM narancs (a narancs az oldal fő műveleté), Rendelhető", () => {
    jelzo([
      {
        id: "a",
        manage_inventory: true,
        allow_backorder: true,
        inventory_quantity: 0,
      },
    ])
    expect(allapot()!.getAttribute("data-allapot")).toBe("rendelheto")
    expect(allapot()!.textContent).toBe("Rendelhető")
    const pont = allapot()!.querySelector("span")!.className
    expect(pont).toContain("bg-tk-navy-2")
    expect(pont).not.toContain("accent")
    expect(pont).not.toContain("bg-tk-ok")
  })

  it("nem kezelt készlet: Rendelhető, soha nem Raktáron", () => {
    jelzo([{ id: "a", manage_inventory: false }])
    expect(allapot()!.getAttribute("data-allapot")).toBe("rendelheto")
  })

  it("a kiválasztott változat dönt: ugyanaz a termék, két változat, két jelzés", () => {
    const valtozatok: V[] = [
      {
        id: "a",
        manage_inventory: true,
        allow_backorder: true,
        inventory_quantity: 5,
      },
      {
        id: "b",
        manage_inventory: true,
        allow_backorder: true,
        inventory_quantity: 0,
      },
    ]
    jelzo(valtozatok, { kivalasztott: 0 })
    expect(allapot()!.getAttribute("data-allapot")).toBe("raktaron")
    cleanup()
    jelzo(valtozatok, { kivalasztott: 1 })
    expect(allapot()!.getAttribute("data-allapot")).toBe("rendelheto")
    cleanup()
    // nothing chosen yet: any variant with stock makes the product "in stock"
    jelzo(valtozatok)
    expect(allapot()!.getAttribute("data-allapot")).toBe("raktaron")
  })

  it("nem megvehető termék: Nincs raktáron; az eladott egyedi darab nem kap másodikat", () => {
    jelzo([
      {
        id: "a",
        manage_inventory: true,
        allow_backorder: false,
        inventory_quantity: 0,
      },
    ])
    expect(allapot()!.getAttribute("data-allapot")).toBe("nincs")
    expect(allapot()!.textContent).toBe("Nincs raktáron")
    cleanup()
    jelzo([{ id: "a", manage_inventory: true, inventory_quantity: 0 }], {
      availability: "ELADVA",
    })
    expect(allapot()).toBeNull()
  })

  it("provider nélkül nincs jelzés és nincs hiba", () => {
    render(<KeszletJelzo />)
    expect(allapot()).toBeNull()
  })
})
