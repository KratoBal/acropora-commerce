import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const befejezes = vi.hoisted(() => ({ googleBefejezesLepessel: vi.fn() }))
vi.mock("@lib/data/google-befejezes", () => befejezes)

import { GET as callback } from "./callback/route"

beforeEach(() => {
  befejezes.googleBefejezesLepessel
    .mockReset()
    .mockResolvedValue({ kimenet: "ok" })
})

const kuldj = (kozeg: string, kerdes: string) =>
  callback(
    new NextRequest(
      `https://shop.test/${kozeg}/auth/google/callback?${kerdes}`,
    ),
    {
      params: Promise.resolve({ countryCode: kozeg }),
    },
  )

/**
 * A GOOGLE VISSZAHIVAS UTVONALA (card 28d69de0, 2. szelet). MI PIROSIT: ha idegen szegmensen (a Google kliensben nincs ra visszahivasi cim) dolgozna; ha az eredmeny nem a belepo oldalra, `?google=` jelzessel, 303-mal irányit; ha a
 * lekerdezes nem jut el a feldolgozasig. (A megerosito link NEM route: oldal, ami nem ir; lasd `megerosites/page.component.spec.tsx`.)
 */
describe("a Google visszahívás útvonala", () => {
  it("finishes the sign-in and sends the visitor to the account page with the outcome", async () => {
    const r = await kuldj("hu", "code=C&state=S")
    expect(r.status).toBe(303)
    expect(r.headers.get("location")).toBe("/hu/account?google=ok")
    expect(befejezes.googleBefejezesLepessel.mock.calls[0]![0]).toBe("hu")
    expect(
      befejezes.googleBefejezesLepessel.mock.calls[0]![1].get("code"),
    ).toBe("C")
  })

  it("a refused sign-in carries its outcome to the page", async () => {
    befejezes.googleBefejezesLepessel.mockResolvedValue({
      kimenet: "nincs-fiok",
    })
    const r = await kuldj("en-hu", "code=C&state=S")
    expect(r.headers.get("location")).toBe("/en-hu/account?google=nincs-fiok")
  })

  it("another segment is a 404 and nothing runs", async () => {
    const r = await kuldj("de-hu", "code=C&state=S")
    expect(r.status).toBe(404)
    expect(befejezes.googleBefejezesLepessel).not.toHaveBeenCalled()
  })
})
