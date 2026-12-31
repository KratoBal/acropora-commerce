import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/i18n/use-translate", () => ({
  useTranslate: () => (kulcs: string) => kulcs,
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

  it("draws nothing without one", () => {
    const { container } = render(<PenztarUzenet fajta={null} />)
    expect(container.innerHTML).toBe("")
  })
})
