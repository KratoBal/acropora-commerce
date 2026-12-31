import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const fetchHivas = vi.hoisted(() => vi.fn())
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: fetchHivas } } }))
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "203.0.113.5" }),
}))

import { hirlevelFeliratkozasAkcio } from "./hirlevel"
import { szoljFeliratkozasAkcio } from "./szolj-hasonlo"

/*
  WHAT TURNS THIS RED: one of the two sign-up actions calling the backend without the signed header; the backend then refuses every sign-up of that form.
*/
const urlap = (mezok: Record<string, string>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(mezok)) f.set(k, v)
  return f
}

beforeEach(() => {
  fetchHivas.mockReset().mockResolvedValue({ subscribed: true })
  vi.stubEnv("STOREFRONT_REVALIDATE_SECRET", "s".repeat(32))
})
afterEach(() => vi.unstubAllEnvs())

describe("a két feliratkozás hívása", () => {
  it.each([
    [
      "hírlevél",
      "/store/newsletter-subscriptions",
      () =>
        hirlevelFeliratkozasAkcio(
          null,
          urlap({ name: "Próba", email: "a@pelda.hu", consent: "on" }),
        ),
    ],
    [
      "szólj, ha jön hasonló",
      "/store/stock-alerts",
      () =>
        szoljFeliratkozasAkcio(
          null,
          urlap({ email: "a@pelda.hu", consent: "on", product_id: "prod_1" }),
        ),
    ],
  ] as const)("%s: aláírt fejléccel megy", async (_nev, ut, kuld) => {
    await kuld()
    expect(fetchHivas).toHaveBeenCalledTimes(1)
    expect(fetchHivas).toHaveBeenCalledWith(
      ut,
      expect.objectContaining({
        method: "POST",
        headers: {
          "x-acropora-sign-up": expect.stringMatching(/^\d{10}\.[a-f0-9]{64}$/),
        },
      }),
    )
  })
})
