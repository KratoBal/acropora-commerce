import { beforeEach, describe, expect, it, vi } from "vitest"

const fetchMock = vi.hoisted(() => vi.fn())
vi.mock("@lib/config", () => ({ sdk: { client: { fetch: fetchMock } } }))
vi.mock("@lib/data/cookies", () => ({
  getAuthHeaders: async () => ({ authorization: "Bearer x" }),
}))
vi.mock("@lib/data/withdrawal-post", () => ({ postWithdrawal: vi.fn() }))

import { retrieveOwnWithdrawalState } from "./own-withdrawal"

beforeEach(() => fetchMock.mockReset())

/*
  WHAT TURNS THIS RED (card 89160116): the shop's "called off before dispatch" lost on the way to the page (the button would
  stand and the shop refuse it), or read out of an older answer that does not say it.
*/
describe("the order page's withdrawal state", () => {
  it("carries the called-off flag, and an answer without it is an ordinary order", async () => {
    fetchMock.mockResolvedValue({
      live_animal: false,
      withdrawals: [],
      cancelled_before_dispatch: true,
    })
    expect(await retrieveOwnWithdrawalState("order_1")).toEqual({
      liveAnimal: false,
      withdrawals: [],
      cancelledBeforeDispatch: true,
    })
    fetchMock.mockResolvedValue({ live_animal: false })
    expect(await retrieveOwnWithdrawalState("order_1")).toEqual({
      liveAnimal: false,
      withdrawals: [],
    })
  })
})
