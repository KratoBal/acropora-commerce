import { afterEach, describe, expect, it, vi } from "vitest"

const tar = vi.hoisted(() => new Map<string, string>())
const set = vi.hoisted(() => vi.fn())
vi.mock("server-only", () => ({}))
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nev: string) =>
      tar.has(nev) ? { name: nev, value: tar.get(nev)! } : undefined,
    set: (nev: string, ertek: string, opt?: { maxAge?: number }) => {
      set(nev, ertek, opt)
      if (opt?.maxAge === -1) tar.delete(nev)
      else tar.set(nev, ertek)
    },
  }),
}))

import {
  getPenztarUzenet,
  getPenztarUzenetNev,
  NINCS_KOSAR,
  removePenztarUzenet,
  setPenztarUzenet,
} from "./cookies"

afterEach(() => {
  tar.clear()
  set.mockClear()
})

describe("the notice cookie of a refused placement", () => {
  it("is read back for its own cart only, and lives for minutes", async () => {
    await setPenztarUzenet("cart_1", "elengedve")
    expect(await getPenztarUzenet("cart_1")).toBe("elengedve")
    expect(await getPenztarUzenet("cart_2")).toBeNull()
    expect(set.mock.calls[0]![2]).toMatchObject({ maxAge: 600, httpOnly: true })
  })

  it("carries the product's name, for its own cart only; a broken value names nothing", async () => {
    const nev = 'Só: "5 kg"; 100%'
    await setPenztarUzenet("cart_1", "elengedveKeves", nev)
    expect(await getPenztarUzenet("cart_1")).toBe("elengedveKeves")
    expect(await getPenztarUzenetNev("cart_1")).toBe(nev)
    expect(await getPenztarUzenetNev("cart_2")).toBeNull()
    tar.set(set.mock.calls[0]![0] as string, "cart_1:elengedveKeves:%E0%A4%A")
    expect(await getPenztarUzenetNev("cart_1")).toBeNull()
    await setPenztarUzenet("cart_1", "elengedve")
    expect(await getPenztarUzenetNev("cart_1")).toBeNull()
  })

  it.each([
    "masholNemSikerult",
    "masholElengedve",
    "masholEllenorzes",
  ] as const)(
    "%s is read back in a browser without a cart, and not beside a cart",
    async (fajta) => {
      await setPenztarUzenet(NINCS_KOSAR, fajta)
      expect(await getPenztarUzenet(NINCS_KOSAR)).toBe(fajta)
      expect(await getPenztarUzenet("cart_1")).toBeNull()
    },
  )

  it("is removed only when there is one: a cookie write redraws the page", async () => {
    await removePenztarUzenet()
    expect(set).not.toHaveBeenCalled()
    await setPenztarUzenet("cart_1", "sikertelen")
    await removePenztarUzenet()
    expect(await getPenztarUzenet("cart_1")).toBeNull()
  })
})
