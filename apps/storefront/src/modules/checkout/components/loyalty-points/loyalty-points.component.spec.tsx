import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const pontBevalt = vi.fn()
const pontLevesz = vi.fn()
vi.mock("@lib/data/husegpont", () => ({
  pontBevalt: (...a: unknown[]) => pontBevalt(...a),
  pontLevesz: (...a: unknown[]) => pontLevesz(...a),
}))
const nyelv = vi.hoisted(() => ({ ut: "hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: nyelv.ut }),
}))

import type { PontAllapot } from "@lib/util/husegpont"
import LoyaltyPoints from "./index"

/** WHAT TURNS IT RED: a state showing another state's sentence, a wrong number sent or a bad one accepted, a refusal that is not told, points that cannot be taken off. */
afterEach(cleanup)
beforeEach(() => {
  nyelv.ut = "hu"
  pontBevalt.mockReset().mockResolvedValue({ ok: true })
  pontLevesz.mockReset().mockResolvedValue({ ok: true })
})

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
const kosar = (total = 39000, pont = 0) => ({
  currency_code: "huf",
  total,
  credit_lines: pont ? [{ amount: pont, reference: "loyalty_points" }] : [],
})
const rajzol = (
  a: PontAllapot | "hiba" | null,
  k = kosar(),
  penztarban = true,
) =>
  render(
    <LoyaltyPoints cart={k as never} allapot={a} penztarban={penztarban} />,
  )
const szoveg = () =>
  (document.body.textContent ?? "").replace(/[\s\u00a0\u202f]+/g, " ")

describe("LoyaltyPoints", () => {
  it("no row for a guest or while switched off", () => {
    expect(rajzol(null).container.innerHTML).toBe("")
  })

  it("points on a cart that became two orders: why they do not pay, and they can be taken off", async () => {
    rajzol(allapot({ blocked: "mixed_cart", max_points: 0 }), kosar(0, 39000))
    expect(screen.getByTestId("pont-bevaltva-mondat").textContent).toContain(
      "Élő állat és szállítható áru együtt van a kosárban",
    )
    fireEvent.click(screen.getByTestId("pont-levesz"))
    await waitFor(() => expect(pontLevesz).toHaveBeenCalled())
  })

  it("a taking off that broke off has its own sentence", async () => {
    pontLevesz.mockRejectedValue(new Error("network"))
    rajzol(allapot(), kosar(34000, 5000))
    fireEvent.click(screen.getByTestId("pont-levesz"))
    await waitFor(() =>
      expect(screen.getByTestId("pont-uzenet").textContent).toBe(
        "A pontot most nem tudtuk levenni. Próbáld újra.",
      ),
    )
  })

  it("A1: one press uses the most that may be used, without a number", async () => {
    rajzol(allapot())
    expect(szoveg()).toContain("5 000 hűségpontod van")
    expect(szoveg()).toContain("Most 5 000 Ft-ot vonhatsz le vele.")
    fireEvent.click(screen.getByTestId("pont-bevalt"))
    await waitFor(() => expect(pontBevalt).toHaveBeenCalledWith())
  })

  it("A2: more points than the total", () => {
    rajzol(allapot({ balance: 50000, max_points: 39000 }))
    expect(szoveg()).toContain("50 000 hűségpontod van")
    expect(szoveg()).toContain(
      "Most 39 000 Ft-ot vonhatsz le vele, ez a teljes összeg.",
    )
  })

  it("A3 and A4: fewer points; a number outside the limits is not sent", async () => {
    rajzol(allapot())
    fireEvent.click(screen.getByTestId("pont-kevesebbet"))
    expect(screen.queryByTestId("pont-bevalt")).toBeNull()
    expect(szoveg()).toContain("100 és 5 000 között.")
    const mezo = screen.getByLabelText("Hány pontot váltasz be?")
    fireEvent.change(mezo, { target: { value: "50" } })
    fireEvent.click(screen.getByTestId("pont-kevesebbet-bevalt"))
    expect(screen.getByRole("alert").textContent).toContain("számot írj be")
    expect(mezo.getAttribute("aria-invalid")).toBe("true")
    expect(pontBevalt).not.toHaveBeenCalled()
    fireEvent.change(mezo, { target: { value: "2 000" } })
    fireEvent.click(screen.getByTestId("pont-kevesebbet-bevalt"))
    await waitFor(() => expect(pontBevalt).toHaveBeenCalledWith(2000))
  })

  it("no 'fewer' when the least is all there is", () => {
    rajzol(allapot({ balance: 100, max_points: 100 }))
    expect(screen.queryByTestId("pont-kevesebbet")).toBeNull()
  })

  it("B1 and B2: the points on the cart, and taking them off", async () => {
    rajzol(allapot(), kosar(34000, 5000))
    expect(szoveg()).toContain("Hűségpont: - 5 000 Ft")
    expect(szoveg()).toContain("a fizetési módot a pontok beváltása után")
    fireEvent.click(
      screen.getByRole("button", { name: "Hűségpont levétele a rendelésről" }),
    )
    await waitFor(() => expect(pontLevesz).toHaveBeenCalled())
    cleanup()
    rajzol(null, kosar(0, 39000))
    expect(szoveg()).toContain(
      "A pontjaid a teljes összeget fedezik, nincs mit fizetned.",
    )
    expect(screen.getByTestId("pont-levesz")).toBeTruthy()
  })

  it.each([
    [
      "min_order",
      { missing_to_min_order: 4200 },
      "30 000 Ft-os végösszegtől váltható be, még 4 200 Ft hiányzik.",
    ],
    ["gift_card", {}, "Ajándékkártya mellett nem váltható be."],
    ["mixed_cart", {}, "A pontjaid megmaradnak."],
    ["min_points", { balance: 60 }, "100 ponttól váltható be."],
  ] as const)("C: %s, no button", (blocked, x, mondat) => {
    rajzol(allapot({ blocked, max_points: 0, ...x }))
    expect(szoveg()).toContain(mondat)
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("C5: the shop cannot be asked; the cart page says nothing then", () => {
    rajzol("hiba")
    expect(szoveg()).toContain("most nem tudjuk lekérni")
    cleanup()
    expect(rajzol("hiba", kosar(), false).container.innerHTML).toBe("")
  })

  it("K1 and K2: on the cart page the points are only named", () => {
    rajzol(allapot(), kosar(), false)
    expect(szoveg()).toContain("A pénztárban váltható be.")
    expect(screen.queryByRole("button")).toBeNull()
    cleanup()
    rajzol(
      allapot({ blocked: "min_order", missing_to_min_order: 4200 }),
      kosar(25800),
      false,
    )
    expect(szoveg()).toContain(
      "A pénztárban váltható be, 30 000 Ft-os végösszegtől.",
    )
  })

  it("a refusal, and an action that breaks off, are told", async () => {
    pontBevalt.mockResolvedValueOnce({
      ok: false,
      kod: "loyaltyPoints.withGiftCard",
    })
    rajzol(allapot())
    fireEvent.click(screen.getByTestId("pont-bevalt"))
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Ajándékkártya mellett",
    )
    pontBevalt.mockRejectedValueOnce(new Error("no network"))
    fireEvent.click(screen.getByTestId("pont-bevalt"))
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Próbáld újra"),
    )
  })

  it("in English", () => {
    nyelv.ut = "en-hu"
    rajzol(allapot())
    expect(szoveg()).toContain("You have 5 000 loyalty points")
  })
})
