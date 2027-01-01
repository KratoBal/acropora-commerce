import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/i18n/use-translate", () => ({
  useTranslate: () => (kulcs: string, p?: Record<string, string>) =>
    p ? `${kulcs} ${JSON.stringify(p)}` : kulcs,
}))

import PenztarUzenet from "./index"

afterEach(cleanup)

describe("the sentence of a refused placement", () => {
  it.each([
    ["elengedve", "checkoutPayment.errNotPlacedReleased"],
    ["sikertelen", "checkoutPayment.errNotPlacedHoldKept"],
    ["leadva", "checkoutPayment.errOrderMadeNoPage"],
    ["visszakerult", "checkoutPayment.pickupLinesBack"],
    ["masikKosar", "checkoutPayment.otherCartStarted"],
    ["masikKosarLevelNelkul", "checkoutPayment.otherCartStartedNoMail"],
    ["masholNemSikerult", "checkoutPayment.elsewherePaymentFailed"],
    ["masholElengedve", "checkoutPayment.elsewhereReleased"],
    ["masholEllenorzes", "checkoutPayment.elsewhereChecking"],
  ] as const)("says it as an alert: %s", (fajta, kulcs) => {
    render(<PenztarUzenet fajta={fajta} />)
    expect(screen.getByRole("alert").textContent).toBe(kulcs)
  })

  it("names the product of a shortage; without a name it says the release only", () => {
    render(<PenztarUzenet fajta="elengedveKeves" nev="Reef só 5 kg" />)
    expect(screen.getByRole("alert").textContent).toBe(
      'checkoutPayment.errNotEnoughStockReleased {"title":"Reef só 5 kg"}',
    )
    cleanup()
    render(<PenztarUzenet fajta="elengedveKeves" nev={null} />)
    expect(screen.getByRole("alert").textContent).toBe(
      "checkoutPayment.errNotPlacedReleased",
    )
  })

  it("draws nothing without one", () => {
    const { container } = render(<PenztarUzenet fajta={null} />)
    expect(container.innerHTML).toBe("")
  })
})
