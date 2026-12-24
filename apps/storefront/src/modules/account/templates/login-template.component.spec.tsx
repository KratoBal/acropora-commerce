import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

let cim = ""
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  useSearchParams: () => new URLSearchParams(cim),
}))
vi.mock("@modules/account/components/login", () => ({
  default: () => <p>belépés</p>,
}))
vi.mock("@modules/account/components/register", () => ({
  default: () => <p>regisztráció</p>,
}))

import LoginTemplate from "./login-template"

/*
  THE SHOP CHAT'S „Regisztrálok" (card 99a83bee). WHAT TURNS THIS RED: the link clicked while the visitor already stands on
  the sign-in page changes the address and leaves the sign-in form there.
*/
afterEach(() => {
  cleanup()
  cim = ""
})

describe("the view asked in the address", () => {
  it("opens the registration when the page is opened with it", () => {
    cim = "nezet=regisztracio"
    render(<LoginTemplate />)
    expect(screen.getByText("regisztráció")).toBeInTheDocument()
  })

  it("follows the address while the page stands", () => {
    const { rerender } = render(<LoginTemplate />)
    expect(screen.getByText("belépés")).toBeInTheDocument()
    cim = "nezet=regisztracio"
    rerender(<LoginTemplate />)
    expect(screen.getByText("regisztráció")).toBeInTheDocument()
    cim = ""
    rerender(<LoginTemplate />)
    expect(screen.getByText("belépés")).toBeInTheDocument()
  })
})
