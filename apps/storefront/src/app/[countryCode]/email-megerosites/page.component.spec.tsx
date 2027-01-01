import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({
  suti: null as string | null,
  retrieveCustomer: vi.fn(),
}))
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nev: string) =>
      nev === "_email_megerosites" && m.suti ? { value: m.suti } : undefined,
  }),
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404")
  },
}))
vi.mock("@lib/data/customer", () => ({ retrieveCustomer: m.retrieveCustomer }))
vi.mock("@lib/i18n/vevoi-forditas", () => ({
  vevoiForditas: async (nyelv: string) => (kulcs: string) =>
    `${nyelv}:${kulcs}`,
}))
vi.mock("@modules/account/components/email-megerosites", () => ({
  default: (adat: unknown) => (
    <pre data-testid="adat">{JSON.stringify(adat)}</pre>
  ),
}))

import Lap, { generateMetadata } from "./page"

/*
  WHAT TURNS THIS RED: the link's token not reaching the page, or an older waiting one winning over it; the token of a reader who has just signed in
  not picked up from its cookie; a text that is no token passed on; the page taking a signed-out reader for a signed-in one; the page of a token
  indexed, or its address handed on.
*/
const token = (b: string) => `${b.repeat(40)}.${b.repeat(43)}`
const lap = async (t?: string | string[], countryCode = "hu") => {
  render(
    await Lap({
      params: Promise.resolve({ countryCode }),
      searchParams: Promise.resolve({ token: t }),
    }),
  )
  return JSON.parse(screen.getByTestId("adat").textContent!)
}
afterEach(() => {
  cleanup()
  m.suti = null
  m.retrieveCustomer.mockReset()
})

describe("the mailed link's page", () => {
  it("signed out: the link's token, over an older waiting one", async () => {
    m.suti = token("b")
    m.retrieveCustomer.mockRejectedValue(new Error("401"))
    expect(await lap(token("a"))).toEqual({
      kozeg: "hu",
      token: token("a"),
      belepve: false,
    })
  })
  it("after the sign-in: the waiting token", async () => {
    m.suti = token("b")
    m.retrieveCustomer.mockResolvedValue({ id: "cus_1" })
    expect(await lap(undefined, "en-hu")).toEqual({
      kozeg: "en-hu",
      token: token("b"),
      belepve: true,
    })
  })
  it("what is not a token is none; what is not a language is not found", async () => {
    m.suti = "x"
    m.retrieveCustomer.mockResolvedValue(null)
    expect((await lap("<script>")).token).toBeNull()
    cleanup()
    expect((await lap([token("a"), token("a")])).token).toBeNull()
    await expect(lap(token("a"), "%2f")).rejects.toThrow("404")
  })
  it("not indexed, no referrer", async () => {
    expect(
      await generateMetadata({
        params: Promise.resolve({ countryCode: "en-hu" }),
        searchParams: Promise.resolve({}),
      }),
    ).toEqual({
      title: "en:account.auth.address.title",
      robots: { index: false, follow: false },
      referrer: "no-referrer",
    })
  })
})
