import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const befejezes = vi.hoisted(() => ({
  googleBefejezes: vi.fn(),
  googleMegerosites: vi.fn(),
}))
vi.mock("@lib/data/google-befejezes", () => befejezes)

import { GET as callback } from "./callback/route"
import { GET as megerosites } from "./megerosites/route"

beforeEach(() => {
  befejezes.googleBefejezes.mockReset().mockResolvedValue("ok")
  befejezes.googleMegerosites.mockReset().mockResolvedValue("osszekotve")
})

const kuldj = (fn: typeof callback, kozeg: string, kerdes: string) =>
  fn(new NextRequest(`https://shop.test/${kozeg}/auth/google/x?${kerdes}`), {
    params: Promise.resolve({ countryCode: kozeg }),
  })

/**
 * A GOOGLE UTVONALAK (card 28d69de0, 2. szelet). MI PIROSIT: ha idegen szegmensen (a Google kliensben nincs ra visszahivasi cim) dolgozna; ha az eredmeny nem a belepo oldalra, `?google=` jelzessel, 303-mal irányit; ha a lekerdezes nem jut el a feldolgozasig.
 */
describe("a Google-utak", () => {
  it("the callback finishes the sign-in and sends the visitor to the account page with the outcome", async () => {
    const r = await kuldj(callback, "hu", "code=C&state=S")
    expect(r.status).toBe(303)
    expect(r.headers.get("location")).toBe(
      "https://shop.test/hu/account?google=ok",
    )
    expect(befejezes.googleBefejezes.mock.calls[0]![0]).toBe("hu")
    expect(befejezes.googleBefejezes.mock.calls[0]![1].get("code")).toBe("C")
  })

  it("a refused sign-in carries its outcome to the page", async () => {
    befejezes.googleBefejezes.mockResolvedValue("nincs-fiok")
    const r = await kuldj(callback, "en-hu", "code=C&state=S")
    expect(r.headers.get("location")).toBe(
      "https://shop.test/en-hu/account?google=nincs-fiok",
    )
  })

  it("another segment is a 404 and nothing runs", async () => {
    for (const fn of [callback, megerosites]) {
      const r = await kuldj(fn, "de-hu", "code=C&state=S&token=T")
      expect(r.status).toBe(404)
    }
    expect(befejezes.googleBefejezes).not.toHaveBeenCalled()
    expect(befejezes.googleMegerosites).not.toHaveBeenCalled()
  })

  it("the confirmation link passes its token and returns the outcome", async () => {
    const r = await kuldj(megerosites, "hu", "token=TOK")
    expect(befejezes.googleMegerosites).toHaveBeenCalledWith("TOK")
    expect(r.headers.get("location")).toBe(
      "https://shop.test/hu/account?google=osszekotve",
    )
    await kuldj(megerosites, "hu", "")
    expect(befejezes.googleMegerosites).toHaveBeenLastCalledWith(null)
  })
})
