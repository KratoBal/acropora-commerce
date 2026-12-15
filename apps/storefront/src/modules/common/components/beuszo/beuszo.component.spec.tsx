import { act, cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import Beuszo from "./index"

let megfigyelok: {
  cb: IntersectionObserverCallback
  opts?: IntersectionObserverInit
  lecsatlakoztatva: boolean
}[] = []

const felallit = ({
  redukalt = false,
  webdriver = false,
  fent = 2000,
  lapMagassag = 6000,
  megfigyelo = true,
}: {
  redukalt?: boolean
  webdriver?: boolean
  fent?: number
  lapMagassag?: number
  megfigyelo?: boolean
} = {}) => {
  megfigyelok = []
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((q: string) => ({
      matches: redukalt && q.includes("reduced-motion"),
    })),
  )
  vi.stubGlobal("innerHeight", 800)
  Object.defineProperty(navigator, "webdriver", {
    value: webdriver,
    configurable: true,
  })
  if (megfigyelo)
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        rec: (typeof megfigyelok)[number]
        constructor(
          cb: IntersectionObserverCallback,
          opts?: IntersectionObserverInit,
        ) {
          this.rec = { cb, opts, lecsatlakoztatva: false }
          megfigyelok.push(this.rec)
        }
        observe() {}
        disconnect() {
          this.rec.lecsatlakoztatva = true
        }
      },
    )
  else vi.stubGlobal("IntersectionObserver", undefined)
  // a lap magassaga (a hibabiztos elerhetoseg-meres ebbol szamol; jsdom-ban 0 lenne)
  Object.defineProperty(document.documentElement, "scrollHeight", {
    value: lapMagassag,
    configurable: true,
  })
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top: fent,
  } as DOMRect)
}

beforeEach(() => felallit())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const be = () => screen.getByTestId("beuszo")
const lathato = () =>
  act(() =>
    megfigyelok[0]!.cb(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    ),
  )

/**
 * A BEUSZO BLOKK (Picasso Mozgas): a kepernyon kivuli blokk elrejtve var, a gorgetesre EGYSZER csuszik be 16 px-rol; ami betolteskor latszik, nem mozog; csokkentett mozgas, bongeszo-automatizalas es megfigyelo nelkul
 * semmi nem mozog es semmi nem marad rejtve. MI PIROSIT: ha a kiszolgalt allapot rejtett (JS nelkul ures lap); ha a latszo blokk is rejtve indul; ha csokkentett mozgasnal / automatizalasnal / megfigyelo nelkul
 * rejtett marad; ha a beuszas nem egyszeri (a megfigyelo nem kapcsol le); ha a lepcso nem 60 ms-os vagy nem all meg otnel; ha a megfigyelo kkünn nem a kepernyo also 12%-aban indit.
 */
describe("Beuszo", () => {
  it("renders its children visible in the served state (the effect has not run)", () => {
    const html = render(
      <Beuszo>
        <p>tartalom</p>
      </Beuszo>,
    ).container.innerHTML
    expect(html).toContain("tartalom")
  })

  it("a block below the fold waits hidden (16 px down), then slides in ONCE and stops observing", () => {
    render(
      <Beuszo>
        <p>x</p>
      </Beuszo>,
    )
    expect(be().getAttribute("data-allapot")).toBe("var")
    expect(be().className).toContain("opacity-0")
    expect(be().className).toContain("translate-y-4")
    // nyomtatasban nem rejtett (a meg nem gorgetett blokk ne legyen ures a papiron)
    expect(be().className).toContain("print:opacity-100")
    expect(megfigyelok[0]!.opts?.rootMargin).toBe("0px 0px -12% 0px")
    lathato()
    expect(be().getAttribute("data-allapot")).toBe("be")
    expect(be().className).toContain("opacity-100")
    expect(be().className).toContain("duration-[var(--dur-reveal)]")
    expect(megfigyelok[0]!.lecsatlakoztatva).toBe(true)
  })

  it("a block already in view at load does not move", () => {
    felallit({ fent: 100 })
    render(
      <Beuszo>
        <p>x</p>
      </Beuszo>,
    )
    expect(be().getAttribute("data-allapot")).toBe("latszik")
    expect(be().className).not.toContain("opacity-0")
    expect(be().className).not.toContain("transition")
    expect(megfigyelok).toHaveLength(0)
  })

  for (const [nev, opt] of [
    ["reduced motion", { redukalt: true }],
    ["browser automation", { webdriver: true }],
    ["no IntersectionObserver", { megfigyelo: false }],
  ] as const)
    it(`${nev}: never hidden, never observed`, () => {
      felallit(opt)
      render(
        <Beuszo>
          <p>x</p>
        </Beuszo>,
      )
      expect(be().getAttribute("data-allapot")).toBe("latszik")
      expect(be().className).not.toContain("opacity-0")
    })

  it("the stagger is 60 ms per step and stops at five elements", () => {
    render(
      <>
        <Beuszo lepcso={0} data-testid="b0">
          <p>a</p>
        </Beuszo>
        <Beuszo lepcso={2} data-testid="b2">
          <p>b</p>
        </Beuszo>
        <Beuszo lepcso={9} data-testid="b9">
          <p>c</p>
        </Beuszo>
      </>,
    )
    expect(screen.getByTestId("b0").style.transitionDelay).toBe("0ms")
    expect(screen.getByTestId("b2").style.transitionDelay).toBe("120ms")
    expect(screen.getByTestId("b9").style.transitionDelay).toBe("240ms")
  })

  /*
    HIBABIZTOS (barracuda 73244): ha a lap nem gorgetheto annyira, hogy a blokk a -12%-os savba erjen, a blokk nem maradhat orokre rejtve. NEM idozito: az elerheto blokk tovabbra is gorgetesre jon (a 1,5 mp alatt nem fed fel semmit).
  */
  it("a block the page can never scroll into the band is shown, a reachable one stays hidden even after the 1.5 s re-check", () => {
    vi.useFakeTimers()
    felallit({ fent: 2000, lapMagassag: 1000 })
    render(
      <Beuszo>
        <p>x</p>
      </Beuszo>,
    )
    expect(be().getAttribute("data-allapot")).toBe("be")
    cleanup()
    felallit({ fent: 2000, lapMagassag: 6000 })
    render(
      <Beuszo>
        <p>x</p>
      </Beuszo>,
    )
    act(() => void vi.advanceTimersByTime(3000))
    expect(be().getAttribute("data-allapot")).toBe("var")
    vi.useRealTimers()
  })
})
