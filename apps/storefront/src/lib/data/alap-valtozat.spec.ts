import { beforeEach, describe, expect, it, vi } from "vitest"

const kerdes = vi.hoisted(() => vi.fn())
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: kerdes } } }))
vi.mock("./cookies", () => ({ getCacheOptions: async () => ({}) }))

import { valtozatNev } from "@modules/cart/components/item/valtozat"

import { alapValtozatNevNelkul, csakAlapValtozat } from "./alap-valtozat"

const ALAP = [{ title: "Kivitel", values: [{ value: "Alap" }] }]
const sor = (product_id: string, title: string) => ({
  product_id,
  variant: { id: `v_${product_id}`, title },
})

beforeEach(() => kerdes.mockReset())

/**
 * Card d39c4bd0. FAILS IF a product with nothing to choose shows its variant's stale name under its title, or a product
 * with something to choose loses the name of the chosen variant.
 */
describe("the only, default variant is never named", () => {
  it("blanks the name of the default variant and leaves a real one, whatever the names say", async () => {
    kerdes.mockResolvedValue({
      products: [
        { id: "p1", options: ALAP },
        {
          id: "p2",
          options: [
            { title: "Kivitel", values: [{ value: "Alap" }, { value: "Pro" }] },
          ],
        },
        {
          id: "p3",
          options: [{ title: "Méret", values: [{ value: "5 kg" }] }],
        },
      ],
    })
    const [kosar] = await alapValtozatNevNelkul([
      [
        sor("p1", "Rena 150W fűtő"),
        sor("p2", "Alap"),
        sor("p3", "5 kg"),
        sor("p4", "not in the shop's list"),
      ],
    ])
    expect(kosar.map((s) => valtozatNev(s.variant.title, "Termék"))).toEqual([
      null,
      "Alap",
      "5 kg",
      "not in the shop's list",
    ])
  })

  it("asks once for the products of every order given, and keeps them apart", async () => {
    kerdes.mockResolvedValue({ products: [{ id: "p1", options: ALAP }] })
    const [elso, masodik] = await alapValtozatNevNelkul([
      [sor("p1", "Régi név")],
      [sor("p1", "Régi név"), sor("p2", "XL")],
    ])
    expect(kerdes).toHaveBeenCalledTimes(1)
    expect(kerdes.mock.calls[0][1].query.id).toEqual(["p1", "p2"])
    expect(elso.map((s) => s.variant.title)).toEqual([""])
    expect(masodik.map((s) => s.variant.title)).toEqual(["", "XL"])
  })

  it("leaves the lines as they came when the shop cannot be asked, and asks nothing for nothing", async () => {
    kerdes.mockRejectedValue(new Error("502"))
    const sorok = [sor("p1", "Régi név")]
    expect(await alapValtozatNevNelkul([sorok])).toEqual([sorok])
    kerdes.mockReset()
    await alapValtozatNevNelkul([[{ product_id: "p1", variant: null }]])
    expect(kerdes).not.toHaveBeenCalled()
  })

  it("is the one option with the one value, nothing looser", () => {
    expect(csakAlapValtozat(ALAP)).toBe(true)
    expect(csakAlapValtozat([])).toBe(false)
    expect(csakAlapValtozat(undefined)).toBe(false)
    expect(csakAlapValtozat([...ALAP, ...ALAP])).toBe(false)
    expect(
      csakAlapValtozat([{ title: "Kivitel", values: [{ value: "Pro" }] }]),
    ).toBe(false)
  })
})
