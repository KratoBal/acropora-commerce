import { describe, expect, it } from "vitest"
import {
  jovairasNeve,
  jovairassalFizetve,
  pontJovairas,
  pontNezet,
  pontSzam,
  szamKiiras,
  type PontAllapot,
} from "./husegpont"

const pont = (amount: number) => ({ amount, reference: "loyalty_points" })
const kartya = (amount: number) => ({ amount, reference: "gift_card" })
const allapot = (x: Partial<PontAllapot> = {}): PontAllapot => ({
  balance: 5000,
  max_points: 5000,
  min_points: 100,
  min_order: 30000,
  point_value: 1,
  missing_to_min_order: 0,
  blocked: null,
  ...x,
})

describe("pontJovairas", () => {
  it("counts only the points' rows, a part given back taken off", () => {
    expect(
      pontJovairas({ total: 1, credit_lines: [pont(5000), kartya(3000)] }),
    ).toEqual({ osszeg: 5000 })
    expect(
      pontJovairas({ total: 1, credit_lines: [pont(5000), pont(-2000)] }),
    ).toEqual({ osszeg: 3000 })
    expect(pontJovairas({ total: 1, credit_lines: [kartya(3000)] })).toBeNull()
  })
})

describe("what paid for everything", () => {
  it.each([
    ["points", [pont(39000)], 0, "guestOrder.pointsLine"],
    [
      "points, a rounding hair left",
      [pont(39000)],
      0.3,
      "guestOrder.pointsLine",
    ],
    ["a gift card", [kartya(39000)], 0, "checkoutPayment.giftCard"],
    ["points for a part", [pont(5000)], 34000, null],
    ["nothing", [], 0, null],
  ])("%s", (_nev, credit_lines, total, nev) => {
    const kosar = {
      total: total as number,
      credit_lines: credit_lines as never,
    }
    expect(jovairasNeve(kosar)).toBe(nev)
    expect(jovairassalFizetve(kosar)).toBe(nev !== null)
  })
})

describe("pontNezet", () => {
  const kosar = { total: 39000, credit_lines: [] }
  it("no row for a guest, for no points and for a cart that buys a gift card", () => {
    expect(pontNezet(kosar, null).fajta).toBe("rejtve")
    expect(
      pontNezet(kosar, allapot({ balance: 0, blocked: "min_points" })).fajta,
    ).toBe("rejtve")
    expect(
      pontNezet(kosar, allapot({ blocked: "gift_card_purchase" })).fajta,
    ).toBe("rejtve")
  })
  it("the shop's reason stands", () => {
    for (const ok of [
      "min_points",
      "mixed_cart",
      "gift_card",
      "min_order",
    ] as const)
      expect(pontNezet(kosar, allapot({ blocked: ok, max_points: 0 }))).toEqual(
        { fajta: "akadaly", ok },
      )
  })
  it("the most that may be used, and whether it is the whole total", () => {
    expect(pontNezet(kosar, allapot())).toEqual({
      fajta: "bevalthato",
      pont: 5000,
      osszeg: 5000,
      mindent: false,
    })
    expect(
      pontNezet(kosar, allapot({ balance: 50000, max_points: 39000 })),
    ).toMatchObject({ pont: 39000, mindent: true })
    expect(
      pontNezet(kosar, allapot({ max_points: 5000, point_value: 2 })),
    ).toMatchObject({ osszeg: 10000 })
  })
  it("points already on the cart are shown even when the shop does not answer or switched the redemption off", () => {
    const rajta = { total: 34000, credit_lines: [pont(5000)] }
    for (const a of [null, "hiba", allapot()] as const)
      expect(pontNezet(rajta, a)).toEqual({
        fajta: "bevaltva",
        osszeg: 5000,
        mindent: false,
        vegyes: false,
      })
    expect(pontNezet(kosar, "hiba")).toEqual({ fajta: "hiba" })
  })
})

describe("points on a cart that became two orders", () => {
  const vegyes = allapot({ blocked: "mixed_cart", max_points: 0 })
  it.each([
    ["a part", 34000, 5000],
    ["everything", 0, 39000],
  ])("they paid %s: nothing is said to be covered", (_nev, total, osszeg) => {
    const rajta = { total, credit_lines: [pont(osszeg)] }
    expect(pontNezet(rajta, vegyes)).toEqual({
      fajta: "bevaltva",
      osszeg,
      mindent: false,
      vegyes: true,
    })
    expect(pontNezet(rajta, allapot())).toMatchObject({
      mindent: total === 0,
      vegyes: false,
    })
  })
})

describe("pontSzam", () => {
  it.each([
    ["2 000", 2000],
    ["2\u00a0000", 2000],
    ["100", 100],
    ["5000", 5000],
    ["99", null],
    ["5001", null],
    ["", null],
    ["1.5", null],
    ["-200", null],
    ["kétszáz", null],
  ])("%s", (szoveg, vart) => {
    expect(pontSzam(szoveg, 100, 5000)).toBe(vart)
  })
})

it("a four-digit count is grouped too", () => {
  expect(szamKiiras(5000).replace(/\s/g, " ")).toBe("5 000")
})
