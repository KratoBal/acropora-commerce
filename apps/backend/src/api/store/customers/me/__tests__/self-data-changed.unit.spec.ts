import { EventEmitter } from "node:events"

import middlewares from "../../../../middlewares"
import { announceSelfDataChange, CUSTOMER_SELF_DATA_CHANGED_EVENT } from "../self-data-changed"

/*
  THE CUSTOMER'S OWN CHANGE, SAID BY THE STORE ROUTES (barracuda on commerce #1180). WHAT TURNS THIS RED: an event on a failed answer, or
  without a signed-in customer; no event after a successful one; an event before the answer is out; the profile or one of the address routes
  without the announcement; the password route with it (it has its own mail).
*/
const run = (status: number, actor: string | null) => {
  const emitted: unknown[] = []
  const res = Object.assign(new EventEmitter(), { statusCode: status })
  const req = {
    auth_context: actor ? { actor_id: actor } : undefined,
    scope: { resolve: () => ({ emit: async (m: unknown) => void emitted.push(m) }) },
  }
  let nexted = false
  announceSelfDataChange(req as never, res as never, () => void (nexted = true))
  const before = emitted.length
  res.emit("finish")
  return { emitted, before, nexted }
}

describe("announceSelfDataChange", () => {
  it("a successful answer for a signed-in customer: one event with the customer's id, AFTER the answer", () => {
    const r = run(200, "cus_1")
    expect(r.nexted).toBe(true)
    expect(r.before).toBe(0)
    expect(r.emitted).toEqual([{ name: CUSTOMER_SELF_DATA_CHANGED_EVENT, data: { id: "cus_1" } }])
  })

  it("a failed answer, or no signed-in customer: no event", () => {
    expect(run(400, "cus_1").emitted).toEqual([])
    expect(run(500, "cus_1").emitted).toEqual([])
    expect(run(200, null).emitted).toEqual([])
  })

  it("is on the profile and the three address routes, and not on the password route", () => {
    const routes = middlewares.routes ?? []
    const has = (matcher: string, method: string) =>
      routes.some((r) => {
        const methods = (r as { methods?: string[]; method?: string | string[] }).methods ?? [(r as { method?: string }).method].flat()
        return r.matcher === matcher && methods.includes(method) && (r.middlewares ?? []).includes(announceSelfDataChange as never)
      })
    expect(has("/store/customers/me", "POST")).toBe(true)
    expect(has("/store/customers/me/addresses", "POST")).toBe(true)
    expect(has("/store/customers/me/addresses/:address_id", "POST")).toBe(true)
    expect(has("/store/customers/me/addresses/:address_id", "DELETE")).toBe(true)
    expect(has("/store/customers/me/password", "POST")).toBe(false)
  })
})
