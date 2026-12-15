import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
vi.mock("@lib/data/customer", () => ({ login: vi.fn(), signup: vi.fn() }))
vi.mock("react-dom", async (orig) => ({
  ...(await orig<typeof import("react-dom")>()),
  useFormStatus: () => ({ pending: false }),
}))

vi.mock("@lib/data/google-login", () => ({ googleKezdes: vi.fn() }))

import { A2Provider } from "@modules/common/a2-context"

import Login from "../login"

afterEach(cleanup)

const lap = (a2: boolean) =>
  render(
    <A2Provider ertek={a2}>
      <Login setCurrentView={() => undefined} />
    </A2Provider>,
  )

/**
 * A BELEPES AZ A v2 MEGJELENESBEN (Picasso belepes.html, 2026-12-14). MI PIROSIT: ha a kapcsolo nelkuli oldal valtozna (a regi kartya, sargarez-barna gomb, ritkitott nagybetus "FIOK" jelolo marad); ha az A v2 kartya
 * megtartana a nagybetus jelolot; ha a mezo keret nem a `--field-border`, a magassag nem 44 px, a fokusz nem a 3 px gyuru; ha a fo gomb nem a kozos narancs fo-gomb (19 px/700, 52 px); ha az "Elfelejtett jelszo?" nem
 * a kozos link; ha a cimke nem a 13 px / 600 szerep.
 */
describe("a belépés az A v2 kapcsoló mögött", () => {
  it("without the switch: the old card, the old heritage button, the eyebrow", () => {
    lap(false)
    expect(screen.getByTestId("sign-in-button").className).toContain(
      "bg-acr-heritage",
    )
    expect(screen.getByTestId("login-page").textContent).toMatch(/Fiók/i)
    expect(screen.getByTestId("email-input").className).toContain(
      "border-acr-line",
    )
  })

  it("with the switch: the shared card, no eyebrow, the h1 role, the shared primary button", () => {
    lap(true)
    const kartya = screen.getByTestId("login-page")
    expect(kartya.className).toContain("bg-tk-surface")
    expect(kartya.className).not.toContain("small:border")
    expect(kartya.querySelector("p.uppercase")).toBeNull()
    expect(screen.getByRole("heading", { level: 1 }).className).toContain(
      "text-h1",
    )
    const gomb = screen.getByTestId("sign-in-button")
    expect(gomb.className).toContain("bg-tk-accent")
    expect(gomb.className).toContain("text-button")
    expect(gomb.className).not.toContain("bg-acr-heritage")
  })

  it("with the switch: the field is 44 px, the field border, the focus ring; the label the 13/600 role", () => {
    lap(true)
    const mezo = screen.getByTestId("email-input")
    for (const osztaly of [
      "h-[var(--touch)]",
      "rounded-[var(--r-btn)]",
      "border-tk-field",
      "hover:border-tk-field-hover",
      "focus-visible:border-tk-focus",
      "focus-visible:outline-[3px]",
    ])
      expect(mezo.className.split(" ")).toContain(osztaly)
    expect(mezo.className).not.toContain("border-acr-line")
    expect(screen.getByLabelText("E-mail", { exact: false }).id).toBe(mezo.id)
    expect((mezo.previousElementSibling as HTMLElement).className).toContain(
      "text-label",
    )
  })

  it("with the switch: the forgotten-password link is the shared link, 44 px", () => {
    lap(true)
    const link = screen.getByTestId("forgot-password-link")
    expect(link.className).toContain("underline")
    expect(link.className).toContain("min-h-[var(--touch)]")
    expect(link.className).not.toContain("text-acr-heritage")
  })
})
