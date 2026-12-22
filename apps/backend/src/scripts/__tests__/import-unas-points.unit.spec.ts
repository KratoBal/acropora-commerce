import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { LOYALTY_MODULE } from "../../modules/loyalty"
import importUnasPoints from "../import-unas-points"

/*
  THE K7 SCRIPT'S TWO WRITES BEHIND ONE GUARD (task commerce-k7-eles-kapcsolo). The guard's rules are measured in
  `unas-opening-write-guard.unit.spec.ts`; here only that BOTH writes go through it. WHAT TURNS THIS RED: `apply` or `reverse` writing on a live
  key without `confirm_live_shop`, or on the test shop with it; either of them not writing on the live shop that is named, or on the test shop as
  before; the live confirmation standing in for the plan's two numbers; a plan writing.
*/
const HOST = "shop.example.test"
const TEST_SHOP = { STRIPE_API_KEY: "sk_test_abc123" }
const LIVE_SHOP = { STRIPE_API_KEY: "sk_live_abc123", ACROPORA_SHOP_ENV: "production", ACROPORA_STOREFRONT_URL: `https://${HOST}` }
const NAMES = ["STRIPE_API_KEY", "ACROPORA_SHOP_ENV", "ACROPORA_STOREFRONT_URL"] as const

const dir = mkdtempSync(join(tmpdir(), "k7-"))
const file = join(dir, "rows.json")
const before = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]))
const setEnv = (env: Record<string, string | undefined>) => {
  for (const name of NAMES) {
    if (env[name] === undefined) delete process.env[name]
    else process.env[name] = env[name]
  }
}

type Entry = { id: string; customer_id: string; points: number; reference: string }

/** One UNAS customer tied to one account; the ledger keeps what is written. */
const shop = (entries: Entry[] = []) => {
  const customers = [{ id: "cus_1", email: "a@example.test", has_account: true, metadata: { unas_customer_id: "7", unas_identity: "imported" } }]
  const loyalty = {
    balanceOf: async (id: string) => entries.filter((e) => e.customer_id === id).reduce((sum, e) => sum + e.points, 0),
    listLoyaltyEntries: async (filters: { reference?: string }) => entries.filter((e) => e.reference === filters.reference),
    addEntryChecked: async (input: Omit<Entry, "id">) => {
      const entry = { id: `loyent_${entries.length + 1}`, ...input }
      entries.push(entry)
      return { status: "ok", entry }
    },
  }
  const container = {
    resolve: (key: string) => {
      if (key === LOYALTY_MODULE) return loyalty
      if (key === ContainerRegistrationKeys.QUERY) return { graph: async () => ({ data: customers }) }
      return { listCustomers: async () => customers, retrieveCustomer: async () => customers[0], error: () => {}, warn: () => {}, info: () => {} }
    },
  }
  const run = (input: Record<string, unknown>) =>
    importUnasPoints({ container, args: [Buffer.from(JSON.stringify({ file, ...input })).toString("base64")] } as never)
  return { run, entries }
}

const APPLY = { mode: "apply", confirm_credits: 1, confirm_points: 120 }
const REVERSE = { mode: "reverse", confirm_reversals: 1, confirm_points: 120 }
const opened = (): Entry[] => [{ id: "loyent_1", customer_id: "cus_1", points: 120, reference: "unas-nyito:7" }]

let log: jest.SpyInstance
beforeAll(() => writeFileSync(file, JSON.stringify([{ unas_id: "7", email: "a@example.test", balance: 120 }])))
beforeEach(() => {
  log = jest.spyOn(console, "log").mockImplementation(() => {})
})
afterEach(() => {
  log.mockRestore()
  setEnv(before)
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe.each([
  ["apply", APPLY, (): Entry[] => [], { points: 120, reference: "unas-nyito:7" }],
  ["reverse", REVERSE, opened, { points: -120, reference: "unas-nyito-vissza:7" }],
])("%s", (_mode, input, start, written) => {
  it("writes on the test shop as before, without any new field", async () => {
    setEnv(TEST_SHOP)
    const { run, entries } = shop(start())
    await run(input)
    expect(entries.slice(start().length)).toEqual([expect.objectContaining(written)])
  })

  it("writes on the live shop when it is named", async () => {
    setEnv(LIVE_SHOP)
    const { run, entries } = shop(start())
    await run({ ...input, confirm_live_shop: HOST })
    expect(entries.slice(start().length)).toEqual([expect.objectContaining(written)])
  })

  it.each([
    ["the live shop without its name", LIVE_SHOP, {}, /not a Stripe TEST key/],
    ["the live shop under another name", LIVE_SHOP, { confirm_live_shop: "other.example.test" }, /does not name this shop/],
    ["the test shop with the live confirmation", TEST_SHOP, { confirm_live_shop: HOST }, /not a Stripe LIVE key/],
    ["the named live shop without the plan's numbers", LIVE_SHOP, { confirm_live_shop: HOST, confirm_points: 121 }, /does not repeat the/],
  ])("writes nothing on %s", async (_name, env, extra, message) => {
    setEnv(env)
    const { run, entries } = shop(start())
    await expect(run({ ...input, ...extra })).rejects.toThrow(message)
    expect(entries).toEqual(start())
  })
})

it("after a reverse the same file is credited again, in a new round, and the plan line says it is a repeat", async () => {
  setEnv(TEST_SHOP)
  const { run, entries } = shop()
  await run(APPLY)
  await run(REVERSE)
  await run(APPLY)
  expect(entries.map((e) => [e.reference, e.points])).toEqual([
    ["unas-nyito:7", 120],
    ["unas-nyito-vissza:7", -120],
    ["unas-nyito:7:2", 120],
  ])
  const plans = log.mock.calls.map(([line]) => String(line)).filter((line) => line.startsWith("MEASURE-RESULT plan "))
  expect(plans.map((line) => JSON.parse(line.slice("MEASURE-RESULT plan ".length)).repeat_credits)).toEqual([0, 1])
  await expect(run(APPLY)).rejects.toThrow(/does not repeat the plan \(0 credits/)
})

it("a plan and a reverse-plan run on any shop, write nothing, and say what the shop is", async () => {
  for (const env of [TEST_SHOP, LIVE_SHOP]) {
    setEnv(env)
    const { run, entries } = shop(opened())
    await run({ mode: "plan" })
    await run({ mode: "reverse-plan" })
    expect(entries).toEqual(opened())
  }
  const lines = log.mock.calls.map(([line]) => String(line))
  expect(lines).toContain(`MEASURE-RESULT shop {"stripe_key":"live","production":true,"storefront_host":"${HOST}"}`)
  expect(lines.join("\n")).not.toContain("abc123")
})
