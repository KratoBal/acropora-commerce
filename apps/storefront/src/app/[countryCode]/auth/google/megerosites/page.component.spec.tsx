import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const mock = vi.hoisted(() => ({
  megerosit: vi.fn(),
  megerosites: vi.fn(),
  navigalas: vi.fn(),
}))
vi.mock("@lib/data/google-login", () => ({ googleMegerosit: mock.megerosit }))
vi.mock("@lib/data/google-befejezes", () => ({
  googleMegerosites: mock.megerosites,
}))
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  notFound: () => {
    mock.navigalas("404")
    throw new Error("NEXT_NOT_FOUND")
  },
  redirect: (cim: string) => {
    mock.navigalas(cim)
    throw new Error("NEXT_REDIRECT")
  },
}))

import GoogleMegerosites from "./page"

const token = (email: string) =>
  `${Buffer.from(JSON.stringify({ email, purpose: "google-link" })).toString("base64url")}.alairas`
const rajzol = async (kozeg: string, t?: string) =>
  render(
    await GoogleMegerosites({
      params: Promise.resolve({ countryCode: kozeg }),
      searchParams: Promise.resolve(t === undefined ? {} : { token: t }),
    }),
  )

beforeEach(() => {
  mock.megerosit.mockReset()
  mock.megerosites.mockReset()
  mock.navigalas.mockReset()
})
afterEach(cleanup)

/**
 * A MEGEROSITO LINK OLDALA (card 28d69de0; barracuda 73561). MI PIROSIT: ha az oldal megnyitasa (GET) barmit megerosit / kotne (a levelezo link-ellenorzoi maguk megnyitjak a linket: fiok-atvetel); ha a gomb nem a szerver-muvelet
 * urlapja a tokennel; ha a cim a tokenbol nem jelenik meg; ha token nelkul vagy idegen szegmensen is oldal allna.
 */
describe("a megerősítő link oldala", () => {
  it("opening the page writes NOTHING: no confirmation is called by rendering", async () => {
    await rajzol("hu", token("vevo@pelda.hu"))
    expect(mock.megerosites).not.toHaveBeenCalled()
    expect(mock.megerosit).not.toHaveBeenCalled()
  })

  it("shows the address and a button whose form carries the token and the segment to the server action", async () => {
    await rajzol("hu", token("vevo@pelda.hu"))
    expect(
      screen.getByTestId("google-megerosites-kerdes").textContent,
    ).toContain("vevo@pelda.hu")
    const gomb = screen.getByTestId("google-megerosites-gomb")
    expect(gomb.getAttribute("type")).toBe("submit")
    const urlap = gomb.closest("form")!
    expect(
      (urlap.querySelector('input[name="token"]') as HTMLInputElement).value,
    ).toBe(token("vevo@pelda.hu"))
    expect(
      (urlap.querySelector('input[name="kozeg"]') as HTMLInputElement).value,
    ).toBe("hu")
  })

  it("a token without a readable address still asks the question, without the address", async () => {
    await rajzol("hu", "rossz.token")
    expect(screen.getByTestId("google-megerosites-kerdes").textContent).toBe(
      "Összekapcsolod a Google-fiókodat a boltbeli fiókoddal?",
    )
  })

  it("without a token the visitor is sent to the account page as invalid", async () => {
    await expect(rajzol("hu")).rejects.toThrow("NEXT_REDIRECT")
    expect(mock.navigalas).toHaveBeenCalledWith(
      "/hu/account?google=ervenytelen",
    )
  })

  it("another segment is a 404", async () => {
    await expect(rajzol("de-hu", token("a@b.hu"))).rejects.toThrow(
      "NEXT_NOT_FOUND",
    )
  })
})
