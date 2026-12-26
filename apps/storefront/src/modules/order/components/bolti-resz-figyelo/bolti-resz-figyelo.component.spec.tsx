import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const hivas = vi.hoisted(() => ({
  refresh: vi.fn(),
  bovit: vi.fn(async (_id: string) => true),
}))
vi.mock("next/navigation", () => ({
  useRouter: () => router,
}))
vi.mock("@lib/data/bolti-resz", () => ({
  vedFelBoltiRendelest: hivas.bovit,
}))
const router = { refresh: hivas.refresh }

import BoltiReszFigyelo, { FRISSITES_KOR, FRISSITES_MS } from "."

beforeEach(() => {
  vi.useFakeTimers()
  hivas.refresh.mockReset()
  hivas.bovit.mockClear()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const teljen = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms))

describe("a bolti rész figyelője", () => {
  it("amíg hiányzik, időközönként újrarajzol, és egy idő után abbahagyja", async () => {
    render(<BoltiReszFigyelo orderId="order_A" kesz={false} />)
    expect(hivas.refresh).not.toHaveBeenCalled()
    await teljen(FRISSITES_MS)
    expect(hivas.refresh).toHaveBeenCalledTimes(1)
    await teljen(FRISSITES_MS * FRISSITES_KOR * 2)
    expect(hivas.refresh).toHaveBeenCalledTimes(FRISSITES_KOR)
    expect(hivas.bovit).not.toHaveBeenCalled()
  })

  it("a 30 perces határon túlig figyel", () => {
    expect(FRISSITES_MS * FRISSITES_KOR).toBeGreaterThan(30 * 60_000)
  })

  it("a lap elhagyásakor leáll", async () => {
    const { unmount } = render(
      <BoltiReszFigyelo orderId="order_A" kesz={false} />,
    )
    unmount()
    await teljen(FRISSITES_MS * 3)
    expect(hivas.refresh).not.toHaveBeenCalled()
  })

  it("ha elkészült, egyszer bővít és egyszer rajzol újra, tovább nem", async () => {
    const { rerender } = render(
      <BoltiReszFigyelo orderId="order_A" kesz={false} />,
    )
    rerender(<BoltiReszFigyelo orderId="order_A" kesz />)
    await teljen(FRISSITES_MS * 3)
    rerender(<BoltiReszFigyelo orderId="order_A" kesz />)
    await teljen(0)
    expect(hivas.bovit).toHaveBeenCalledTimes(1)
    expect(hivas.bovit).toHaveBeenCalledWith("order_A")
    expect(hivas.refresh).toHaveBeenCalledTimes(1)
  })

  it("ha a bővítés egyszer nem sikerül, a következő körben újra próbálja", async () => {
    hivas.bovit.mockResolvedValueOnce(false)
    hivas.bovit.mockRejectedValueOnce(new Error("a háttér újraindul"))
    render(<BoltiReszFigyelo orderId="order_A" kesz />)
    await teljen(0)
    expect(hivas.refresh).not.toHaveBeenCalled()
    await teljen(FRISSITES_MS)
    expect(hivas.refresh).not.toHaveBeenCalled()
    await teljen(FRISSITES_MS)
    expect(hivas.refresh).toHaveBeenCalledTimes(1)
    await teljen(FRISSITES_MS * 3)
    expect(hivas.bovit).toHaveBeenCalledTimes(3)
    expect(hivas.refresh).toHaveBeenCalledTimes(1)
  })
})
