import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const nav = vi.hoisted(() => ({ countryCode: "hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: nav.countryCode }),
}))
const muvelet = vi.hoisted(() => ({
  emailMegerosites: vi.fn(),
  emailMegerositesBelepes: vi.fn(),
  emailMegerositesUjra: vi.fn(),
}))
vi.mock("@lib/data/email-megerosites", () => muvelet)

import EmailMegerosites from "./index"
import EmailMegerositesSav from "./sav"

/*
  WHAT TURNS THIS RED: the page confirming by itself on opening; the token staying in the address bar; a signed-out reader offered the
  confirmation instead of the sign-in (or the token lost on the way there); a bad link offering a button; the success gone when the page
  refreshes without the token; an outcome in another outcome's words; the band's button sending again after an answer.
*/
const TOKEN = `${"a".repeat(40)}.${"b".repeat(43)}`
const szoveg = () =>
  screen.getByTestId("email-megerosites-szoveg").textContent ?? ""
const kuld = async (gomb: string) => {
  await act(async () => {
    fireEvent.submit(screen.getByTestId(gomb).closest("form")!)
  })
}
const kuldott = (f: ReturnType<typeof vi.fn>, hely: number) =>
  Object.fromEntries((f.mock.calls[0]![hely] as FormData).entries())

beforeEach(() => {
  nav.countryCode = "hu"
  window.history.replaceState(null, "", `/hu/email-megerosites?token=${TOKEN}`)
})
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

describe("the mailed link's page", () => {
  it("signed in: asks, writes nothing by itself, and takes the token out of the address", async () => {
    render(<EmailMegerosites kozeg="hu" token={TOKEN} belepve />)
    expect(szoveg()).toBe("Erősítsd meg, hogy ez az e-mail-cím a tiéd.")
    expect(muvelet.emailMegerosites).not.toHaveBeenCalled()
    expect(window.location.href).not.toContain("token")
    muvelet.emailMegerosites.mockResolvedValue({ state: "success" })
    await kuld("email-megerosites-gomb")
    expect(kuldott(muvelet.emailMegerosites, 1)).toEqual({ token: TOKEN })
    expect(szoveg()).toContain("megerősítettük")
    expect(screen.queryByTestId("email-megerosites-gomb")).toBeNull()
  })

  it("the success stays when the page refreshes without the token", async () => {
    muvelet.emailMegerosites.mockResolvedValue({ state: "success" })
    const lap = render(<EmailMegerosites kozeg="hu" token={TOKEN} belepve />)
    await kuld("email-megerosites-gomb")
    lap.rerender(<EmailMegerosites kozeg="hu" token={null} belepve />)
    expect(szoveg()).toContain("megerősítettük")
  })

  it("signed out: the button signs in, with the token and the page's language", async () => {
    render(<EmailMegerosites kozeg="en-hu" token={TOKEN} belepve={false} />)
    expect(szoveg()).toContain("Előbb lépj be")
    await kuld("email-megerosites-gomb")
    expect(kuldott(muvelet.emailMegerositesBelepes, 0)).toEqual({
      kozeg: "en-hu",
      token: TOKEN,
    })
    expect(muvelet.emailMegerosites).not.toHaveBeenCalled()
  })

  it.each([
    ["invalid", "Ez a link nem érvényes", false],
    ["sign_in", "Előbb lépj be", true],
    ["failed", "Most nem sikerült megerősíteni", true],
  ] as const)("an answer of %s: its own words", async (error, mondat, gomb) => {
    muvelet.emailMegerosites.mockResolvedValue({ state: "error", error })
    render(<EmailMegerosites kozeg="hu" token={TOKEN} belepve />)
    await kuld("email-megerosites-gomb")
    expect(szoveg()).toContain(mondat)
    expect(!!screen.queryByTestId("email-megerosites-gomb")).toBe(gomb)
    expect(
      screen.getByTestId("email-megerosites-szoveg").getAttribute("role"),
    ).toBe("alert")
  })

  it("no token: the link is not valid, nothing to press but the account", () => {
    render(<EmailMegerosites kozeg="hu" token={null} belepve={false} />)
    expect(szoveg()).toContain("Ez a link nem érvényes")
    expect(screen.queryByTestId("email-megerosites-gomb")).toBeNull()
    expect(
      screen.getByTestId("email-megerosites-fiok").getAttribute("href"),
    ).toBe("/hu/account")
  })

  it("in English on the English page", () => {
    nav.countryCode = "en-hu"
    render(<EmailMegerosites kozeg="en-hu" token={TOKEN} belepve />)
    expect(screen.getByRole("heading").textContent).toBe(
      "Confirm your e-mail address",
    )
  })
})

describe("the account's band", () => {
  it.each([
    ["sent", "Hamarosan megkapod a levelet"],
    ["confirmed", "már meg van erősítve"],
    ["too_many", "Ma már több levelet nem"],
    ["failed", "Most nem sikerült elküldeni"],
  ])("%s", async (valasz, mondat) => {
    muvelet.emailMegerositesUjra.mockResolvedValue(valasz)
    render(<EmailMegerositesSav />)
    expect(screen.getByTestId("email-megerosites-sav").textContent).toContain(
      "Erősítsd meg az e-mail-címed a levelünkben kapott linkkel. Utána írjuk jóvá a pontjaidat. Ha nincs meg a levél, itt kérheted.",
    )
    await kuld("email-megerosites-ujra")
    expect(
      screen.getByTestId("email-megerosites-valasz").textContent,
    ).toContain(mondat)
    expect(screen.queryByTestId("email-megerosites-ujra")).toBeNull()
  })
})
