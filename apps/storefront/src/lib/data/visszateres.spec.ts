import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("server-only", () => ({}))
const sdk = vi.hoisted(() => ({ client: { fetch: vi.fn() } }))
vi.mock("@lib/config", () => ({ sdk }))
const sutik = vi.hoisted(() => ({ id: "cart_1" as string | undefined }))
vi.mock("@lib/data/cookies", () => ({
  getCartId: async () => sutik.id,
  getAuthHeaders: async () => ({}),
}))

import { visszateresMegerositve } from "./visszateres"

const KARTYA = {
  provider_id: "pp_stripe_stripe",
  status: "pending",
  data: { id: "pi_1" },
}
const UTANVET = {
  provider_id: "pp_system_default",
  status: "pending",
  data: {},
}
const kosar = (payment_sessions: unknown[]) =>
  sdk.client.fetch.mockResolvedValue({
    cart: { id: "cart_1", payment_collection: { payment_sessions } },
  })

beforeEach(() => {
  sdk.client.fetch.mockReset()
  sutik.id = "cart_1"
})

describe("a 3DS visszatérés a kosár MOSTANI fizetéséhez tartozik-e", () => {
  // the cached cart has no session: `stripe-start` does not invalidate it (b3ac8a37)
  it("tár nélkül olvas", async () => {
    kosar([KARTYA])

    expect(await visszateresMegerositve("pi_1")).toBe(true)
    expect(sdk.client.fetch).toHaveBeenCalledWith(
      "/store/carts/cart_1",
      expect.objectContaining({ cache: "no-store" }),
    )
  })

  it("a webhook által már leadott kosár (authorized) is átmegy", async () => {
    kosar([{ ...KARTYA, status: "authorized" }])
    expect(await visszateresMegerositve("pi_1")).toBe(true)
  })

  it.each([
    ["utánvétet választott", [UTANVET]],
    ["nincs munkamenet", []],
    ["másik fizetés vár", [{ ...KARTYA, status: "error" }, UTANVET]],
    ["másik azonosító", [{ ...KARTYA, data: { id: "pi_2" } }]],
    ["visszavont", [{ ...KARTYA, status: "canceled" }]],
    ["nem kártya", [{ ...KARTYA, provider_id: "pp_system_default" }]],
  ])("nem: %s", async (_nev, munkamenetek) => {
    kosar(munkamenetek)
    expect(await visszateresMegerositve("pi_1")).toBe(false)
  })

  it("nem, ha az olvasás elbukik, vagy nincs azonosító vagy kosár", async () => {
    sdk.client.fetch.mockRejectedValue(new Error("nem elérhető"))
    expect(await visszateresMegerositve("pi_1")).toBe(false)
    kosar([KARTYA])
    expect(await visszateresMegerositve(undefined)).toBe(false)
    sutik.id = undefined
    expect(await visszateresMegerositve("pi_1")).toBe(false)
  })
})
