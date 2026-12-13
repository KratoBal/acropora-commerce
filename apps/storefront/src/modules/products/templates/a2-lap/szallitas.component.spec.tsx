import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ productShipping: vi.fn() }))
vi.mock("@lib/data/product-shipping", () => adat)
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})

import { CEG_NYITVA } from "@lib/ceg"

import A2Szallitas from "./szallitas"

beforeEach(() => {
  adat.productShipping.mockReset()
})
afterEach(cleanup)

/**
 * AZ ATVETEL ES SZALLITAS BLOKK AZ A V2 LAPON (eedb3e4e, majd Balazs 2026-12-13 "ezt rendezzuk"). MI PIROSIT: ha a dij vagy a hatar nem a kapott szam lenne; ha a bolti atvetel sora nem az elso, vagy nem ugyanolyan alaku, mint a
 * szallitoke (nev balra, ar jobbra, kisebb masodik sor alatta); ha a fejlec nem egy, "Atvetel es szallitas"; ha az ingyenes hatar nelkuli (nehez) sor "ingyenes" masodik sort kapna; ha a megvehetetlen termeken atvetel sor allna; ha
 * ures blokkbol ures cim maradna; ha az angol lap magyarul irna; ha az osszeg nem forint-alaku; ha a nyitvatartas nem a ceg adata.
 */
const ujSzoveg = (e: Element | null) =>
  (e?.textContent ?? "").replace(/\s/g, "")

describe("A2Szallitas", () => {
  it("one heading, then the pickup row and a row per carrier, every row in the same shape", async () => {
    adat.productShipping.mockResolvedValue([
      { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
    ])
    render(
      await A2Szallitas({
        productId: "p",
        countryCode: "hu",
        boltiAtvetel: true,
      }),
    )
    expect(screen.getAllByRole("heading")).toHaveLength(1)
    expect(
      screen.getByRole("heading", { name: "Átvétel és szállítás" }),
    ).toBeTruthy()
    const sorok = screen.getAllByRole("listitem")
    expect(sorok.map((sor) => sor.getAttribute("data-testid"))).toEqual([
      "a2-szallitas-ATVETEL",
      "a2-szallitas-GLS_NORMAL",
      "a2-szallitas-FOXPOST",
    ])
    for (const sor of sorok) {
      // the same shape: a first line of name and price, a grey second line
      const elso = sor.children[0]!
      expect(elso.children).toHaveLength(2)
      expect(elso.className).toContain("justify-between")
      expect(sor.children[1]?.tagName).toBe("P")
    }
    const atvetel = screen.getByTestId("a2-szallitas-ATVETEL")
    expect(atvetel.children[0]!.children[0]!.textContent).toBe("Bolti átvétel")
    expect(atvetel.children[0]!.children[1]!.textContent).toBe("Ingyenes")
    expect(atvetel.children[1]!.textContent).toBe(CEG_NYITVA.join(", "))
    const gls = screen.getByTestId("a2-szallitas-GLS_NORMAL")
    expect(gls.children[0]!.children[0]!.textContent).toBe(
      "GLS házhozszállítás és csomagpont",
    )
    expect(ujSzoveg(gls.children[0]!.children[1]!)).toBe("3500Ft")
    expect(ujSzoveg(gls.children[1]!)).toBe("ingyenes50000Ftfelett")
    const fox = screen.getByTestId("a2-szallitas-FOXPOST")
    expect(ujSzoveg(fox.children[0]!.children[1]!)).toBe("1150Ft")
    expect(ujSzoveg(fox.children[1]!)).toBe("ingyenes30000Ftfelett")
  })

  it("a carrier that is never free has a price and no second line", async () => {
    adat.productShipping.mockResolvedValue([
      { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
    ])
    render(await A2Szallitas({ productId: "p", countryCode: "hu" }))
    const sor = screen.getByTestId("a2-szallitas-GLS_HEAVY")
    expect(ujSzoveg(sor.children[0]!.children[1]!)).toBe("4500Ft")
    expect(sor.children).toHaveLength(1)
    expect(sor.textContent).not.toContain("ingyenes")
  })

  it("no pickup row when the product cannot be bought; the carriers alone still show", async () => {
    adat.productShipping.mockResolvedValue([
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
    ])
    render(await A2Szallitas({ productId: "p", countryCode: "hu" }))
    expect(screen.queryByTestId("a2-szallitas-ATVETEL")).toBeNull()
    expect(screen.getByTestId("a2-szallitas-FOXPOST")).toBeTruthy()
  })

  it("a pickup-only product (no delivery line) shows the pickup row alone", async () => {
    adat.productShipping.mockResolvedValue([])
    render(
      await A2Szallitas({
        productId: "p",
        countryCode: "hu",
        boltiAtvetel: true,
      }),
    )
    expect(screen.getAllByRole("listitem")).toHaveLength(1)
    expect(screen.getByTestId("a2-szallitas-ATVETEL")).toBeTruthy()
  })

  it("nothing at all, not an empty heading, when there is no line, no answer and no pickup", async () => {
    adat.productShipping.mockResolvedValue([])
    expect(await A2Szallitas({ productId: "p", countryCode: "hu" })).toBeNull()
    adat.productShipping.mockResolvedValue(null)
    expect(await A2Szallitas({ productId: "p", countryCode: "hu" })).toBeNull()
  })

  it("the English page speaks English", async () => {
    adat.productShipping.mockResolvedValue([
      { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
    ])
    render(
      await A2Szallitas({
        productId: "p",
        countryCode: "en-hu",
        boltiAtvetel: true,
      }),
    )
    expect(
      screen.getByRole("heading", { name: "Pickup and shipping" }),
    ).toBeTruthy()
    expect(screen.getByTestId("a2-szallitas-FOXPOST").textContent).toContain(
      "Foxpost parcel point",
    )
    const atvetel = screen.getByTestId("a2-szallitas-ATVETEL").textContent
    expect(atvetel).toContain("Shop pickup")
    expect(atvetel).toContain("Free")
  })
})
