import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { hydrateRoot, type Root } from "react-dom/client"
import { renderToString } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const rogzites = vi.fn(async (_: unknown) => "nincs-belepve")
// SAJAT PROMISE, nem a mocke: a vitest a mock visszaadott promise-ara figyelot tesz
// (settledResults), es attol egy kezeletlen elutasitas kezeltnek latszana
vi.mock("@lib/data/suti-hozzajarulas", () => ({
  sutiDontesRogzitese: async (d: unknown) => await rogzites(d),
}))
let utvonal = "/hu"
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => utvonal,
}))

import {
  consentAlapSzkript,
  olvasDontes,
  SUTI_DONTES_JELOLO,
  SUTI_HOZZAJARULAS_VERZIO,
  SUTI_NEV,
  sutiSor,
} from "@lib/util/suti-hozzajarulas"

import { SutiBeallitasGomb } from "./suti-beallitas-gomb"
import SutiAblak from "./suti-ablak"

/**
 * A SUTI-ABLAK (d5515c7d). MI PIROSIT: ha dontes nelkul nem jelenik meg, vagy
 * ervenyes dontesnel megis; ha a "Csak a szuksegesek" barmit engedelyez; ha a
 * Beallitasok alapbol bekapcsolt kategoriat mutat; ha a mentes nem a sutibe
 * megy, vagy nem frissiti a Consent Mode jeleit; ha a lablec gombja nem nyitja
 * ujra (visszavonas); ha a szerveres rogzites hibaja megakasztja a mentest;
 * ha az OS-elonezetben is megjelenik; ha a sav nincs a szerver-HTML-ben, vagy
 * dontott latogatonal az elso festeskor latszik, vagy a hidratalas eltér (T10).
 */
const torolSuti = () => {
  document.cookie = `${SUTI_NEV}=; Path=/; Max-Age=0`
}
const gtag = vi.fn()

beforeEach(() => {
  torolSuti()
  utvonal = "/hu"
  gtag.mockReset()
  rogzites.mockClear()
  ;(window as { gtag?: unknown }).gtag = gtag
})
afterEach(() => {
  cleanup()
  torolSuti()
})

describe("az elso latogatas", () => {
  it("dontes nelkul megjelenik, harom gombbal es a ket tajekoztato linkjevel", () => {
    render(<SutiAblak />)
    expect(screen.getByTestId("suti-ablak").getAttribute("data-nezet")).toBe(
      "savos",
    )
    expect(screen.getByTestId("suti-mindet")).toBeTruthy()
    expect(screen.getByTestId("suti-szukseges")).toBeTruthy()
    expect(screen.getByTestId("suti-beallitasok-gomb")).toBeTruthy()
    expect(
      screen.getByTestId("suti-adatkezeles-link").getAttribute("href"),
    ).toBe("/hu/jogi/adatkezeles")
    expect(
      screen.getByTestId("suti-tajekoztato-link").getAttribute("href"),
    ).toBe("/hu/jogi/suti")
  })

  it("a Csak a szuksegesek mindent tilt, a sutibe ir, frissiti a jeleket, es bezar", () => {
    render(<SutiAblak />)
    fireEvent.click(screen.getByTestId("suti-szukseges"))
    expect(olvasDontes(document.cookie)).toMatchObject({
      statisztika: false,
      marketing: false,
    })
    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied",
      analytics_storage: "denied",
    })
    expect(screen.queryByTestId("suti-ablak")).toBeNull()
    expect(rogzites).toHaveBeenCalledWith({
      statisztika: false,
      marketing: false,
    })
  })

  it("a Mindet elfogadom mindkettot engedi", () => {
    render(<SutiAblak />)
    fireEvent.click(screen.getByTestId("suti-mindet"))
    expect(olvasDontes(document.cookie)).toMatchObject({
      statisztika: true,
      marketing: true,
    })
    expect(gtag).toHaveBeenCalledWith(
      "consent",
      "update",
      expect.objectContaining({
        ad_storage: "granted",
        analytics_storage: "granted",
      }),
    )
  })

  it("a Beallitasokban a ket kategoria alapbol ki, es csak a kivalasztott megy", () => {
    render(<SutiAblak />)
    fireEvent.click(screen.getByTestId("suti-beallitasok-gomb"))
    const stat = screen.getByTestId("suti-statisztika") as HTMLInputElement
    const mark = screen.getByTestId("suti-marketing") as HTMLInputElement
    expect(stat.checked).toBe(false)
    expect(mark.checked).toBe(false)
    fireEvent.click(stat)
    fireEvent.click(screen.getByTestId("suti-mentes"))
    expect(olvasDontes(document.cookie)).toMatchObject({
      statisztika: true,
      marketing: false,
    })
  })

  it("a szerveres rogzites hibaja nem akasztja meg a helyi mentest, es nem marad kezeletlen", async () => {
    const kezeletlen: unknown[] = []
    const figyelo = (ok: unknown) => void kezeletlen.push(ok)
    process.on("unhandledRejection", figyelo)
    try {
      rogzites.mockRejectedValueOnce(new Error("halozat"))
      render(<SutiAblak />)
      fireEvent.click(screen.getByTestId("suti-mindet"))
      expect(olvasDontes(document.cookie)).toMatchObject({ statisztika: true })
      expect(screen.queryByTestId("suti-ablak")).toBeNull()
      await new Promise((r) => setTimeout(r, 0))
      expect(kezeletlen).toEqual([])
    } finally {
      process.off("unhandledRejection", figyelo)
    }
  })
})

describe("a meglevo dontes", () => {
  it("ervenyes dontesnel nem jelenik meg", () => {
    document.cookie = sutiSor(
      {
        verzio: SUTI_HOZZAJARULAS_VERZIO,
        idopont: "2026-11-11T00:00:00.000Z",
        statisztika: true,
        marketing: true,
      },
      false,
    )
    render(<SutiAblak />)
    expect(screen.queryByTestId("suti-ablak")).toBeNull()
  })

  it("regi verzioju dontesnel ujra kerdez", () => {
    document.cookie = sutiSor(
      {
        verzio: "2020-01-01",
        idopont: "2020-01-01T00:00:00.000Z",
        statisztika: true,
        marketing: true,
      },
      false,
    )
    render(<SutiAblak />)
    expect(screen.getByTestId("suti-ablak")).toBeTruthy()
  })

  it("a lablec gombja a beallitasokkal nyitja ujra, es ott visszavonhato", () => {
    document.cookie = sutiSor(
      {
        verzio: SUTI_HOZZAJARULAS_VERZIO,
        idopont: "2026-11-11T00:00:00.000Z",
        statisztika: true,
        marketing: true,
      },
      false,
    )
    render(
      <>
        <SutiAblak />
        <SutiBeallitasGomb felirat="Sütibeállítások" />
      </>,
    )
    expect(screen.queryByTestId("suti-ablak")).toBeNull()
    act(() => {
      fireEvent.click(screen.getByTestId("footer-suti-beallitasok"))
    })
    expect(screen.getByTestId("suti-ablak").getAttribute("data-nezet")).toBe(
      "beallitasok",
    )
    // az elozo dontes latszik, es egy kattintassal visszavonhato
    expect(
      (screen.getByTestId("suti-marketing") as HTMLInputElement).checked,
    ).toBe(true)
    fireEvent.click(screen.getByTestId("suti-szukseges"))
    expect(olvasDontes(document.cookie)).toMatchObject({
      statisztika: false,
      marketing: false,
    })
    expect(gtag).toHaveBeenLastCalledWith(
      "consent",
      "update",
      expect.objectContaining({
        ad_storage: "denied",
        analytics_storage: "denied",
      }),
    )
  })
})

describe("az OS-elonezet", () => {
  it("a kezdolap-elonezetben nem jelenik meg", () => {
    utvonal = "/hu/kezdolap-elonezet"
    render(<SutiAblak />)
    expect(screen.queryByTestId("suti-ablak")).toBeNull()
  })
})

/**
 * A STATIKUS HTML (T10, commerce-audit-2026-12-16). A sav a szerver-renderben all (kulonben a hidratalas utan festodik, es
 * ez lesz a lap kesett LCP-eleme), dontott latogatonal pedig a `<head>` szkriptje es a `globals.css` szabalya rejti el az
 * elso festes elott. A szabalyt a valodi `globals.css`-bol veszi, a jelolot a valodi szkript teszi ki.
 */
describe("a statikus HTML", () => {
  const dontes = () =>
    (document.cookie = sutiSor(
      {
        verzio: SUTI_HOZZAJARULAS_VERZIO,
        idopont: "2026-11-11T00:00:00.000Z",
        statisztika: false,
        marketing: false,
      },
      false,
    ))
  const rejtoSzabaly = () => {
    const css = readFileSync(
      join(process.cwd(), "src/styles/globals.css"),
      "utf-8",
    )
    const szabaly = css.match(/html\[data-suti-dontes\][^{]*\{[^}]*\}/)
    expect(szabaly, "a rejto szabaly a globals.css-ben").not.toBeNull()
    return szabaly![0]
  }
  let stilus: HTMLStyleElement | null = null
  let gyoker: Root | null = null
  let doboz: HTMLDivElement | null = null
  afterEach(() => {
    act(() => gyoker?.unmount())
    gyoker = null
    doboz?.remove()
    doboz = null
    stilus?.remove()
    stilus = null
    document.documentElement.removeAttribute(SUTI_DONTES_JELOLO)
    delete (window as { dataLayer?: unknown }).dataLayer
  })
  // a szerver-HTML egy dobozban, ahogy a bongeszo az elso festeskor latja (szkript nelkul, hidratalas elott)
  const statikus = () => {
    doboz = document.createElement("div")
    doboz.innerHTML = renderToString(<SutiAblak />)
    document.body.appendChild(doboz)
    return doboz.querySelector<HTMLElement>('[data-testid="suti-ablak"]')
  }
  const headSzkript = () =>
    new Function("window", "document", consentAlapSzkript())(window, document)

  it("a sav a szerver-renderben all, savos nezetben, a harom gombbal", () => {
    const html = renderToString(<SutiAblak />)
    expect(html).toContain('data-testid="suti-ablak"')
    expect(html).toContain('data-nezet="savos"')
    expect(html).toContain("data-suti-ablak")
    for (const gomb of [
      "suti-mindet",
      "suti-szukseges",
      "suti-beallitasok-gomb",
    ])
      expect(html).toContain(`data-testid="${gomb}"`)
  })

  it("dontott latogatonal az elso festeskor nem latszik (nincs villanas)", () => {
    dontes()
    stilus = document.createElement("style")
    stilus.textContent = rejtoSzabaly()
    document.head.appendChild(stilus)
    headSzkript()
    const sav = statikus()
    expect(sav).not.toBeNull()
    expect(getComputedStyle(sav!).display).toBe("none")
  })

  it("dontes nelkul az elso festeskor latszik", () => {
    stilus = document.createElement("style")
    stilus.textContent = rejtoSzabaly()
    document.head.appendChild(stilus)
    headSzkript()
    expect(document.documentElement.hasAttribute(SUTI_DONTES_JELOLO)).toBe(
      false,
    )
    expect(getComputedStyle(statikus()!).display).not.toBe("none")
  })

  it("a szabaly csak a savot rejti: a lablecbol nyitott Beallitasok dontott latogatonal is latszik", () => {
    dontes()
    stilus = document.createElement("style")
    stilus.textContent = rejtoSzabaly()
    document.head.appendChild(stilus)
    headSzkript()
    const sav = statikus()!
    sav.setAttribute("data-nezet", "beallitasok")
    expect(getComputedStyle(sav).display).not.toBe("none")
  })

  it.each([
    ["dontes nelkul a sav marad", false, "savos"],
    ["dontesnel a csatolas utan bezar", true, null],
  ])("a hidratalas egyezik a szerver-HTML-lel: %s", (_, vanDontes, vart) => {
    if (vanDontes) dontes()
    const hibak: unknown[] = []
    statikus()
    act(() => {
      gyoker = hydrateRoot(doboz!, <SutiAblak />, {
        onRecoverableError: (h) => void hibak.push(h),
      })
    })
    expect(hibak).toEqual([])
    expect(
      doboz!
        .querySelector('[data-testid="suti-ablak"]')
        ?.getAttribute("data-nezet") ?? null,
    ).toBe(vart)
  })
})
