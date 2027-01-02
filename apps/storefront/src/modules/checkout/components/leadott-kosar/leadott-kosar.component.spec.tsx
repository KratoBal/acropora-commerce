import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { StrictMode } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

const hivas = vi.hoisted(() => ({ kosarMarLeadva: vi.fn() }))
vi.mock("@modules/checkout/components/payment-button/kosar-mar-leadva", () => ({
  kosarMarLeadva: hivas.kosarMarLeadva,
}))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  unstable_rethrow: () => {},
}))

import LeadottKosar from "./index"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const szoveg = () => screen.getByTestId("leadott-kosar").textContent

describe("a cart that is already an order", () => {
  it("goes on once, through the same action as the pay button", async () => {
    hivas.kosarMarLeadva.mockResolvedValue({ leadva: true })
    render(
      <StrictMode>
        <LeadottKosar />
      </StrictMode>,
    )
    await waitFor(() => expect(hivas.kosarMarLeadva).toHaveBeenCalledWith("hu"))
    expect(hivas.kosarMarLeadva).toHaveBeenCalledTimes(1)
    expect(szoveg()).toContain("már leadtuk")
  })

  it("says that the order may exist when the way on fails", async () => {
    hivas.kosarMarLeadva.mockRejectedValue(new Error("gone"))
    render(<LeadottKosar />)
    await waitFor(() => expect(szoveg()).toContain("frissítsd az oldalt"))
    expect(szoveg()).not.toContain("rendeléseid között")
  })
})
