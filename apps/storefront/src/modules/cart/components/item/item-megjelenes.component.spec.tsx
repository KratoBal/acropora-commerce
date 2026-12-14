import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
vi.mock("@lib/data/cart", () => ({
  updateLineItem: vi.fn(),
  deleteLineItem: vi.fn(async () => undefined),
}))

import Item from "./index"

afterEach(cleanup)

const sor = (quantity = 2): HttpTypes.StoreCartLineItem =>
  ({
    id: "item-1",
    quantity,
    product_title: "Próba termék",
    title: "Kicsi",
    product_handle: "proba-termek",
    thumbnail: null,
    total: 1000 * quantity,
    original_total: 1000 * quantity,
    variant: {
      id: "variant-1",
      title: "Kicsi",
      product: { id: "prod-1", metadata: {}, images: [] },
    },
  }) as unknown as HttpTypes.StoreCartLineItem

const teljes = (item = sor()) =>
  render(
    <table>
      <tbody>
        <Item item={item} type="full" currencyCode="huf" />
      </tbody>
    </table>,
  )

/**
 * A KOSAR SORA, PICASSO TERVE SZERINT (2026-12-14; barracuda akadalymentessegi pontjai). MI PIROSIT: ha a termek neve megint nem link (a cim-link a nev); ha a kep linkje ujra
 * kulon fokuszpont es kulon felolvasott link lenne (ugyanoda vezet); ha a Torles gomb ujra ikon lenne felirat nelkul vagy 44 px alatti; ha telefonon nem latszana a darabar; ha az ar nem a
 * szamok betujeben (Space Grotesk) allna.
 */
describe("a kosár sora", () => {
  it("a termék neve a link: pontosan egy elérhető link vezet a termékre, a kép linkje rejtett és nem fókuszálható", () => {
    teljes()
    const elerheto = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("href")?.endsWith("/termek/proba-termek"))
    expect(elerheto).toHaveLength(1)
    expect(elerheto[0]).toHaveAccessibleName("Próba termék")
    const kepLink = document.querySelector('a[aria-hidden="true"]')!
    expect(kepLink.getAttribute("tabindex")).toBe("-1")
    expect(kepLink.getAttribute("href")).toContain("/termek/proba-termek")
  })

  it("a Törlés szöveges gomb, legalább 44 px magas céllal, nem ikon", () => {
    teljes()
    const gomb = screen.getByTestId("product-delete-button")
    expect(gomb.textContent).toBe("Törlés")
    expect(gomb.className).toContain("min-h-[var(--touch)]")
    expect(gomb.querySelector("svg")).toBeNull()
  })

  it("telefonon is látszik a darabár (a sorösszeg alatt), az ár a számok betűjében áll", () => {
    teljes()
    const darab = screen.getByTestId("product-unit-price-mobile")
    expect(darab.textContent).toMatch(/1\s?000\s?Ft \/ db/)
    expect(darab.className).toContain("small:hidden")
    expect(screen.getByTestId("product-price").className).toContain("font-num")
    expect(screen.getByTestId("product-price").textContent).toMatch(
      /2\s?000\s?Ft/,
    )
  })

  it("a mennyiség-választó legalább 44 px magas", () => {
    teljes()
    expect(screen.getByTestId("product-select-button").className).toContain(
      "h-[var(--touch)]",
    )
  })
})
