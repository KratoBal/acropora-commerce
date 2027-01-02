const check = jest.fn()
jest.mock("../../workflows/utils/failed-refunds", () => ({ checkFailedRefunds: (...a: unknown[]) => check(...a) }))
jest.mock("../../workflows/utils/failed-refunds-operations", () => ({ failedRefundOperations: () => "ops" }))

import lookForFailedRefunds from "../look-for-failed-refunds"

/* WHAT TURNS IT RED: the round by hand writes without being asked to, or on a live key; a mistyped word is taken for "only look". */
describe("the refund check by hand", () => {
  const before = process.env.STRIPE_API_KEY
  const run = (args: string[], key: string) => {
    process.env.STRIPE_API_KEY = key
    return lookForFailedRefunds({ container: {}, args } as never)
  }
  beforeEach(() => {
    check.mockReset().mockResolvedValue({ unseen: [] })
    jest.spyOn(console, "log").mockImplementation(() => undefined)
  })
  afterEach(() => {
    jest.restoreAllMocks()
    if (before === undefined) delete process.env.STRIPE_API_KEY
    else process.env.STRIPE_API_KEY = before
  })

  it("only looks, unless it is told to write", async () => {
    await run([], ["sk", "live", "x"].join("_"))
    expect(check).toHaveBeenLastCalledWith("ops", { write: false })
    await run(["write"], ["sk", "test", "x"].join("_"))
    expect(check).toHaveBeenLastCalledWith("ops", { write: true })
  })

  it("does not write on a live key or without one, and refuses another word", async () => {
    for (const key of [["sk", "live", "x"].join("_"), ["rk", "live", "x"].join("_"), ""]) await expect(run(["write"], key)).rejects.toThrow("test key")
    await expect(run(["wrote"], ["sk", "test", "x"].join("_"))).rejects.toThrow("wrote")
    expect(check).not.toHaveBeenCalled()
  })
})
