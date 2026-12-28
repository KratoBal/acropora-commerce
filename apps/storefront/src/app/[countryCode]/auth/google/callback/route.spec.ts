import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const befejezes = vi.hoisted(() => ({ kimenet: vi.fn() }))
vi.mock("@lib/data/google-befejezes", () => ({
  googleBefejezesLepessel: (...args: unknown[]) => befejezes.kimenet(...args),
}))

import { GET } from "./route"

/*
  A GOOGLE VISSZAHÍVÁS ÁTIRÁNYÍTÁSA (Balázs 2026-12-16 16:27 UTC: a belépés után a vevő a `https://localhost:8000/hu/account?google=hiba` címre került; a
  `payment-return` a9813f18 ugyanez a hiba). MI PIROSÍT: ha a `Location` abszolút (a fordított proxy mögött a `req.nextUrl.origin` a konténer saját címe);
  ha a kimenet nem kerül a címbe; ha a 303 más állapotra vált (a Google-visszahívás GET után a belépő oldalt GET-tel kell nyitni); ha egy idegen
  szegmens nem 404.
*/
describe("GET /{szegmens}/auth/google/callback", () => {
  beforeEach(() =>
    befejezes.kimenet
      .mockReset()
      .mockResolvedValue({ kimenet: "hiba", lepes: "kod-csere" }),
  )

  const keres = (host: string) =>
    new NextRequest(`https://${host}/hu/auth/google/callback?code=C&state=S`)

  it("redirects with a RELATIVE Location, whatever address the container sees", async () => {
    for (const host of ["localhost:8000", "shop-staging.acropora.hu"]) {
      const res = await GET(keres(host), {
        params: Promise.resolve({ countryCode: "hu" }),
      })
      expect(res.status).toBe(303)
      expect(res.headers.get("location")).toBe(
        "/hu/account?google=hiba&lepes=kod-csere",
      )
    }
  })

  it("the outcome travels in the address, and the segment stays", async () => {
    befejezes.kimenet.mockResolvedValue({ kimenet: "ok" })
    const res = await GET(
      new NextRequest("https://x/en-hu/auth/google/callback?code=C&state=S"),
      { params: Promise.resolve({ countryCode: "en-hu" }) },
    )
    expect(res.headers.get("location")).toBe("/en-hu/account?google=ok")
  })

  // a kosárból indult Google-belépés a kimenettel együtt viszi a visszautat, és a sütit eldobja (kártya 125456f5)
  it("carries the way back from the cookie, only a listed key, and clears it", async () => {
    befejezes.kimenet.mockResolvedValue({ kimenet: "ok" })
    const vele = (ertek: string) =>
      GET(
        new NextRequest("https://x/hu/auth/google/callback?code=C&state=S", {
          headers: { cookie: `_belepes_vissza=${ertek}` },
        }),
        { params: Promise.resolve({ countryCode: "hu" }) },
      )
    const kosar = await vele("kosar")
    expect(kosar.headers.get("location")).toBe(
      "/hu/account?google=ok&vissza=kosar",
    )
    expect(kosar.headers.get("set-cookie")).toContain("Max-Age=0")
    const idegen = await vele("https%3A%2F%2Fexample.com")
    expect(idegen.headers.get("location")).toBe("/hu/account?google=ok")
  })

  it("an unknown segment is a 404 and nothing is finished", async () => {
    const res = await GET(keres("shop-staging.acropora.hu"), {
      params: Promise.resolve({ countryCode: "de" }),
    })
    expect(res.status).toBe(404)
    expect(befejezes.kimenet).not.toHaveBeenCalled()
  })

  it("the failing step travels in the address only with an error, only from the closed list, and nothing else does", async () => {
    const adresse = async (eredmeny: unknown) => {
      befejezes.kimenet.mockResolvedValue(eredmeny)
      const res = await GET(keres("shop-staging.acropora.hu"), {
        params: Promise.resolve({ countryCode: "hu" }),
      })
      return res.headers.get("location")
    }
    expect(await adresse({ kimenet: "hiba", lepes: "complete" })).toBe(
      "/hu/account?google=hiba&lepes=complete",
    )
    // an error without a step, a step with a non-error outcome, and a name outside the list: no `lepes`
    expect(await adresse({ kimenet: "hiba" })).toBe("/hu/account?google=hiba")
    expect(await adresse({ kimenet: "ok", lepes: "complete" })).toBe(
      "/hu/account?google=ok",
    )
    expect(await adresse({ kimenet: "hiba", lepes: "x&token=secret" })).toBe(
      "/hu/account?google=hiba",
    )
  })

  it("the backend's status and code join the address only for the backend steps, in the safe shape", async () => {
    const adresse = async (eredmeny: unknown) => {
      befejezes.kimenet.mockResolvedValue(eredmeny)
      const res = await GET(keres("shop-staging.acropora.hu"), {
        params: Promise.resolve({ countryCode: "hu" }),
      })
      return res.headers.get("location")
    }
    expect(
      await adresse({
        kimenet: "hiba",
        lepes: "complete",
        allapot: 500,
        kod: "unexpected_typeerror",
      }),
    ).toBe(
      "/hu/account?google=hiba&lepes=complete&allapot=500&kod=unexpected_typeerror",
    )
    // a step that is not a backend step carries neither
    expect(
      await adresse({
        kimenet: "hiba",
        lepes: "state-elter",
        allapot: 500,
        kod: "x",
      }),
    ).toBe("/hu/account?google=hiba&lepes=state-elter")
    // a hostile code is dropped at the address too
    expect(
      await adresse({
        kimenet: "hiba",
        lepes: "complete",
        allapot: 400,
        kod: "a&token=b",
      }),
    ).toBe("/hu/account?google=hiba&lepes=complete&allapot=400")
  })
})
