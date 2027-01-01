import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const allapot = vi.hoisted(() => ({
  elotoltes: [] as unknown[],
  pending: false,
}))
vi.mock("next/link", async () => {
  const React = await import("react")
  return {
    default: ({ prefetch, children, ...rest }: Record<string, unknown>) => {
      allapot.elotoltes.push(prefetch)
      return React.createElement("a", rest, children as React.ReactNode)
    },
    useLinkStatus: () => ({ pending: allapot.pending }),
  }
})

const { teljesNavigacio } = vi.hoisted(() => ({ teljesNavigacio: vi.fn() }))
vi.mock("@lib/util/teljes-navigacio", () => ({
  teljesNavigacio,
  ujratolt: vi.fn(),
}))

import { kulsoSzkriptBetoltve } from "@lib/util/kulso-szkript"

import NavigaciosJelzo from "../navigacios-jelzo"
import SzandekLink, { SZANDEK_KESLELTETES_MS } from "./index"

const link = () => screen.getByRole("link")
const varj = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const utolso = () => allapot.elotoltes.at(-1)

beforeEach(() => {
  vi.useFakeTimers()
  allapot.elotoltes.length = 0
  allapot.pending = false
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/**
 * THE LINK ASKS FOR ITS PAGE ON INTENT. WHAT TURNS IT RED: a link in view asking for its page (28 freshly made pages for one visitor); a
 * pointer passing over the cards, or a scroll that starts on a card, asking for them; hover, touch or keyboard focus NOT asking (the
 * click would wait longer than it has to); the caller's own handler lost; no sign on the screen while a clicked page is on its way.
 */
describe("SzandekLink", () => {
  it("in view: nothing is asked for", () => {
    render(<SzandekLink href="/hu/store">x</SzandekLink>)
    varj(5_000)
    expect(allapot.elotoltes).toEqual([false])
  })

  it.each([
    ["the pointer rests on it", fireEvent.mouseEnter],
    ["a finger is on it", fireEvent.touchStart],
    ["it has the keyboard's focus", fireEvent.focus],
  ])("%s: Next's default request goes out", (_nev, esemeny) => {
    render(<SzandekLink href="/hu/store">x</SzandekLink>)
    esemeny(link())
    varj(SZANDEK_KESLELTETES_MS - 1)
    expect(utolso()).toBe(false)
    varj(1)
    expect(utolso()).toBeNull()
  })

  it.each([
    ["a passing pointer", fireEvent.mouseEnter, fireEvent.mouseLeave],
    ["a scroll that began on it", fireEvent.touchStart, fireEvent.touchMove],
    ["a cancelled touch", fireEvent.touchStart, fireEvent.touchCancel],
    ["tabbing past it", fireEvent.focus, fireEvent.blur],
    [
      "a tap, which asks for the page itself,",
      fireEvent.touchStart,
      fireEvent.click,
    ],
  ])("%s asks for nothing", (_nev, kezd, elmegy) => {
    render(<SzandekLink href="/hu/store">x</SzandekLink>)
    kezd(link())
    varj(SZANDEK_KESLELTETES_MS - 1)
    elmegy(link())
    varj(5_000)
    expect(allapot.elotoltes).toEqual([false])
  })

  it("the caller's own handlers run too", () => {
    const kezelok = {
      onMouseEnter: vi.fn(),
      onFocus: vi.fn(),
      onClick: vi.fn(),
    }
    render(
      <SzandekLink href="/hu/store" {...kezelok}>
        x
      </SzandekLink>,
    )
    fireEvent.mouseEnter(link())
    fireEvent.focus(link())
    fireEvent.click(link())
    expect(kezelok.onClick).toHaveBeenCalledTimes(1)
    expect(kezelok.onMouseEnter).toHaveBeenCalledTimes(1)
    expect(kezelok.onFocus).toHaveBeenCalledTimes(1)
  })

  it("while the clicked page is on its way the link is marked and the bar is out; both go when it arrived", () => {
    const lap = (
      <>
        <NavigaciosJelzo />
        <SzandekLink href="/hu/store">x</SzandekLink>
      </>
    )
    const { rerender } = render(lap)
    const jel = () => link().querySelector("[data-link-folyamatban]")
    expect(jel()).toBeNull()
    expect(screen.queryByTestId("navigacios-jelzo")).toBeNull()

    allapot.pending = true
    rerender(
      <>
        <NavigaciosJelzo />
        <SzandekLink href="/hu/store">x</SzandekLink>
      </>,
    )
    expect(jel()).not.toBeNull()
    expect(screen.getByTestId("navigacios-jelzo")).toBeTruthy()

    // the link leaves the page with the old content, without a last `pending: false`
    rerender(<NavigaciosJelzo />)
    expect(screen.queryByTestId("navigacios-jelzo")).toBeNull()
  })
})

/**
 * A LINK TO A PAGE NO OUTSIDE SCRIPT MAY RUN ON (the checkout, the account). WHAT TURNS IT RED: the page opened in the same document while such a script runs
 * in it; a full load when none runs or the page is open to it; the caller's own refusal, a new tab or a modified click taken over.
 */
describe("a closed page from a document with an outside script", () => {
  const kattint = (href: string, props = {}, esemeny = {}) => {
    cleanup()
    render(
      <SzandekLink href={href} {...props}>
        x
      </SzandekLink>,
    )
    return fireEvent.click(link(), { button: 0, ...esemeny })
  }
  beforeEach(() => teljesNavigacio.mockReset())
  afterEach(() => {
    delete (window as { __acrKulsoSzkript?: unknown }).__acrKulsoSzkript
  })

  it("no outside script here: the link stays the router's", () => {
    expect(kattint("/hu/checkout#x")).toBe(true)
    expect(teljesNavigacio).not.toHaveBeenCalled()
  })

  it("one runs here: the checkout opens in a new document, a product does not", () => {
    kulsoSzkriptBetoltve("merokod")
    expect(kattint("/hu/checkout?step=address")).toBe(false)
    expect(teljesNavigacio.mock.calls).toEqual([
      [`${window.location.origin}/hu/checkout?step=address`],
    ])
    kattint("/hu/termek/x#y")
    expect(teljesNavigacio).toHaveBeenCalledTimes(1)
  })

  it("the caller's refusal, a new tab and a modified click are left alone", () => {
    kulsoSzkriptBetoltve("merokod")
    kattint("/hu/checkout", {
      onClick: (e: React.MouseEvent) => e.preventDefault(),
    })
    kattint("/hu/checkout", { target: "_blank" })
    kattint("/hu/checkout", {}, { ctrlKey: true })
    kattint("/hu/checkout", {}, { metaKey: true })
    kattint("/hu/checkout", {}, { button: 1 })
    expect(teljesNavigacio).not.toHaveBeenCalled()
  })
})
