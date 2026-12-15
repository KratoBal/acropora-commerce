import { beforeEach, describe, expect, it, vi } from "vitest"

const mock = vi.hoisted(() => ({ megerosites: vi.fn(), navigalas: vi.fn() }))
vi.mock("./google-befejezes", () => ({ googleMegerosites: mock.megerosites }))
vi.mock("next/headers", () => ({ cookies: async () => ({ set: vi.fn() }) }))
vi.mock("next/navigation", () => ({
  redirect: (cim: string) => {
    mock.navigalas(cim)
    throw new Error("NEXT_REDIRECT")
  },
}))
vi.mock("@lib/config", () => ({
  BOLT_CIME: "https://bolt.test",
  BOLT_KULCS: "pk",
}))

import { googleMegerosit } from "./google-login"

const urlap = (kozeg: string | null, token: string | null) => {
  const f = new FormData()
  if (kozeg !== null) f.set("kozeg", kozeg)
  if (token !== null) f.set("token", token)
  return f
}

beforeEach(() => {
  mock.megerosites.mockReset().mockResolvedValue("osszekotve")
  mock.navigalas.mockReset()
})

/**
 * A MEGEROSITES GOMBJA, A SZERVER-MUVELET (barracuda 73561): ez az EGYETLEN hely, ami a tokennel megerosit. MI PIROSIT: ha a muvelet nem hivja a megerositest a tokennel; ha idegen szegmensen is dolgozna; ha a kimenet nem a belepo oldalra
 * megy; ha token nelkul a backendet hivna.
 */
describe("googleMegerosit", () => {
  it("confirms with the token, once, and sends the outcome to the account page", async () => {
    await expect(googleMegerosit(urlap("hu", "TOK"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.megerosites).toHaveBeenCalledTimes(1)
    expect(mock.megerosites).toHaveBeenCalledWith("TOK")
    expect(mock.navigalas).toHaveBeenCalledWith("/hu/account?google=osszekotve")
  })

  it("the outcome of a refused token is told as is", async () => {
    mock.megerosites.mockResolvedValue("ervenytelen")
    await expect(googleMegerosit(urlap("en-hu", "TOK"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.navigalas).toHaveBeenCalledWith(
      "/en-hu/account?google=ervenytelen",
    )
  })

  it("another segment confirms nothing", async () => {
    await expect(googleMegerosit(urlap("de-hu", "TOK"))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.megerosites).not.toHaveBeenCalled()
    expect(mock.navigalas).toHaveBeenCalledWith("/")
  })

  it("a missing token reaches the confirmation as null (it answers invalid), never as a made-up value", async () => {
    mock.megerosites.mockResolvedValue("ervenytelen")
    await expect(googleMegerosit(urlap("hu", null))).rejects.toThrow(
      "NEXT_REDIRECT",
    )
    expect(mock.megerosites).toHaveBeenCalledWith(null)
  })
})
