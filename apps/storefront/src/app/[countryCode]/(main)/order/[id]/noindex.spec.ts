import { describe, expect, it, vi } from "vitest"

/**
 * A RENDELES-OLDALAK KERESOTILTASA (B56, 2026-12-06). MI PIROSIT: ha a visszaigazolo oldal (az azonosito a cimben all) vagy
 * a rendeles-atadas harom oldala (a token a cimben all) indexelheto lesz. A lapok SAJAT `generateMetadata`-ja / `metadata`-ja
 * fut; a lap torzse nem (a modulok, amiket a torzs behuz, ide nem kellenek).
 */
vi.mock("server-only", () => ({}))
vi.mock("@lib/data/orders", () => ({ retrieveOrder: async () => null }))
vi.mock("@lib/i18n/vevoi-forditas", () => ({
  vevoiForditas: async () => (kulcs: string) => kulcs,
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
  redirect: () => {
    throw new Error("NEXT_REDIRECT")
  },
}))
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}))

const NOINDEX = { index: false, follow: false }
const args = { params: Promise.resolve({ countryCode: "hu", id: "order_x" }) }

describe("order pages stay out of search engines", () => {
  it("the confirmation page (the order id is in the address)", async () => {
    const page = await import("./confirmed/page")
    const meta = await page.generateMetadata(args)
    expect(meta.robots).toEqual(NOINDEX)
  })

  it("the order transfer page (the token is in the address)", async () => {
    const page = await import("./transfer/[token]/page")
    expect(page.metadata.robots).toEqual(NOINDEX)
  })

  it("the order transfer accept page", async () => {
    const page = await import("./transfer/[token]/accept/page")
    expect(page.metadata.robots).toEqual(NOINDEX)
  })

  it("the order transfer decline page", async () => {
    const page = await import("./transfer/[token]/decline/page")
    expect(page.metadata.robots).toEqual(NOINDEX)
  })
})
