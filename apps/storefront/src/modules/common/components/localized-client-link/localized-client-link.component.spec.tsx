import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const nav = vi.hoisted(() => ({
  params: {} as Record<string, unknown>,
  pathname: "/",
}))
vi.mock("next/navigation", () => ({
  useParams: () => nav.params,
  usePathname: () => nav.pathname,
}))

import LocalizedClientLink from "./index"
import TeljesBetoltesLink from "../teljes-betoltes-link"

afterEach(cleanup)

/**
 * THE LINKS OF THE ROOT 404 PAGE (K19 sweep, 2026-12-15). MI PIROSIT: a gyoker not-found keretenek (fejlec, menu, lablec) minden linkje `/undefined/...` lett, mert a not-found fajlnak nincs utvonal-parametere
 * (112 a 117 linkbol); az angol utvonalon (`/en-hu/...`) a link a magyar szegmensre esne; egy ismeretlen elso szegmens (`/nincs-oldal`) szegmensnek vetetne.
 */
describe.each([
  ["LocalizedClientLink", LocalizedClientLink],
  ["TeljesBetoltesLink", TeljesBetoltesLink],
])("%s", (_nev, Link) => {
  const href = () => screen.getByRole("link").getAttribute("href")
  const rajzol = () => render(<Link href="/store">x</Link>)

  it("inside the country route the route param is used", () => {
    nav.params = { countryCode: "en-hu" }
    nav.pathname = "/en-hu/store"
    rajzol()
    expect(href()).toBe("/en-hu/store")
  })

  it("without route params (the root 404 page) the first path segment is used when it is a real segment", () => {
    nav.params = {}
    nav.pathname = "/en-hu/nincs-ilyen"
    rajzol()
    expect(href()).toBe("/en-hu/store")
    cleanup()
    nav.pathname = "/hu/nincs-ilyen"
    rajzol()
    expect(href()).toBe("/hu/store")
  })

  it("an unknown first segment, or no path, falls back to the default hu: never /undefined", () => {
    nav.params = {}
    // "/xy/..." and "/de-hu/..." look like segments but are not the shop's: the middleware never lets them stand, and the links must not trust them either
    for (const pathname of [
      "/nincs-ilyen-oldal",
      "/",
      "",
      "/x/y",
      "/xy/nincs",
      "/de-hu/nincs",
    ]) {
      nav.pathname = pathname
      rajzol()
      expect(href()).toBe("/hu/store")
      cleanup()
    }
  })
})
