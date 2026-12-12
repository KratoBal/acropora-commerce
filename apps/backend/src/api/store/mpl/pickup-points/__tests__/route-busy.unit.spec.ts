const warned = { take: true }
jest.mock("../../../../../services/mpl-point-directory", () => ({
  createMplPointDirectory: () => ({
    searchPickupPoints: async () => ({ available: false, reason: "busy" }),
    resolvePickupPoint: async () => null,
    takeBudgetWarning: () => {
      const once = warned.take
      warned.take = false
      return once
    },
  }),
}))

import { GET } from "../route"

/*
  THE SEARCH BUDGET AT THE ROUTE (barracuda #978). MI PIROSÍT: a kimerült keret nem 503 a megnevezett okkal (a kirakat nem tudja,
  hogy most nem kereshet); a napló minden elutasított keresésnél ír (egy elárasztás a naplót is elárasztja), vagy egyszer sem.
*/
describe("GET /store/mpl/pickup-points when the Posta search budget is spent", () => {
  beforeAll(() => {
    process.env.ACROPORA_SO_MPL_POSTAPONT = "so_posta"
  })

  it("answers 503 busy, and logs one line for the window", async () => {
    const warn = jest.fn()
    const call = async () => {
      const res: any = {}
      res.status = (code: number) => ((res.statusCode = code), res)
      res.json = (body: unknown) => ((res.body = body), res)
      await GET(
        {
          validatedQuery: { q: "Ujvaros", option_id: "so_posta", limit: 20 },
          scope: { resolve: () => ({ warn }) },
        } as never,
        res
      )
      return res
    }
    const first = await call()
    const second = await call()
    expect([first.statusCode, second.statusCode]).toEqual([503, 503])
    expect(first.body).toEqual({ available: false, reason: "busy" })
    expect(warn).toHaveBeenCalledTimes(1)
  })
})
