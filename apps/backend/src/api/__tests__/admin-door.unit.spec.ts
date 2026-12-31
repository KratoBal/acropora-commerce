/**
 * THE ADMIN'S OWN ADDRESS, THROUGH MEDUSA'S OWN ROUTER: the router, its authentication and the routes are Medusa's, the guards are the rows of the
 * shop's real `middlewares.ts`. Behind them stand two rows of this test's own, which answer every `/admin` and `/rbac` request with PASSED: a status no guard
 * and no broken service gives, so a request that fell over on the way does not count as one that came through.
 *
 * What must fail: a browser's admin request or a sign-in without the header; a key the shop does not know; the OS's key
 * stopped; the customer's door or the store touched; the header left on the request; a mistyped setting that leaves the door open.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"

import { configManager } from "@medusajs/framework/config"
import { ApiLoader } from "@medusajs/framework/http"
import { defineConfig } from "@medusajs/framework/utils"
import express from "express"

import { ADMIN_DOOR_HEADER, adminDoorProblem } from "../admin-door"
import middlewares from "../middlewares"

const SECRET = "s".repeat(40)
const DOOR = "a1".repeat(32)
const API_KEY = "sk_right"
const PASSED = 299
const IDENTITY = { id: "auth_1", app_metadata: { user_id: "user_1" }, provider_identities: [{ provider: "emailpass", provider_metadata: {} }] }

const quiet = () => {}
const logger = { debug: quiet, info: quiet, warn: quiet, error: quiet, log: quiet, activity: () => "a", success: quiet, failure: quiet, progress: quiet }
const services: Record<string, unknown> = {
  logger,
  query: { graph: async () => ({ data: [{ created_by: "user_1" }] }) },
  api_key: { authenticate: async (token: string) => (token === API_KEY ? { id: "apk_1" } : false) },
  auth: { listAuthIdentities: async () => [IDENTITY], getCredentialsUpdatedAt: async () => null, listAuthMfa: async () => [], listProviderIdentities: async () => [] },
}

let server: http.Server
let dir: string
let port = 0
let seen: (string | undefined)[] = []

type Asked = { door?: string; key?: string; session?: boolean; method?: string }
const ask = (url: string, { door, key, session, method = "GET" }: Asked = {}) =>
  new Promise<number>((done, fail) => {
    const headers: Record<string, string> = { "content-type": "application/json" }
    if (door !== undefined) headers[ADMIN_DOOR_HEADER] = door
    if (key) headers.authorization = `Basic ${Buffer.from(`${key}:`).toString("base64")}`
    if (session) headers["x-test-session"] = "1"
    const request = http.request({ host: "127.0.0.1", port, method, path: url, headers }, (response) => {
      response.resume()
      response.on("end", () => done(response.statusCode ?? 0))
    })
    request.on("error", fail)
    request.end(method === "POST" ? "{}" : undefined)
  })

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "admin-door-"))
  mkdirSync(path.join(dir, "api"))
  const rows = (middlewares.routes ?? []).filter((route) => /^\/(admin|auth|cloud|rbac)(\/:actor_type\/:auth_provider)?$/.test(String(route.matcher)))
  const answer = (_req: unknown, res: { status: (code: number) => { end: () => void } }) => res.status(PASSED).end()
  const ends = ["/admin", "/rbac"].map((matcher) => ({ matcher, middlewares: [answer] }))
  ;(global as any).__adminDoorRoutes = [...rows, ...ends]
  writeFileSync(path.join(dir, "api", "middlewares.js"), "exports.default = { routes: global.__adminDoorRoutes }\n")
  const config = defineConfig({
    projectConfig: {
      databaseUrl: "postgres://none",
      http: { storeCors: "http://x", adminCors: "http://x", authCors: "http://x", jwtSecret: SECRET, cookieSecret: SECRET },
    },
  })
  configManager.loadConfig({ projectConfig: config, baseDir: dir } as never)
  services.configModule = configManager.config
  const container = {
    resolve: (name: string) => {
      if (name in services) return services[name]
      throw new Error(`not in this test: ${name}`)
    },
  }
  const app = express()
  app.use((req: any, res, next) => {
    req.scope = container
    const now = Math.floor(Date.now() / 1000)
    req.session = req.headers["x-test-session"]
      ? { auth_context: { actor_id: "user_1", actor_type: "user", auth_identity_id: "auth_1", auth_provider: "emailpass", iat: now, exp: now + 600 } }
      : {}
    res.on("finish", () => seen.push(req.headers[ADMIN_DOOR_HEADER]))
    next()
  })
  const medusaApi = path.join(path.dirname(require.resolve("@medusajs/medusa/package.json")), "dist", "api")
  await new ApiLoader({ app, sourceDir: [medusaApi, path.join(dir, "api")], container } as never).load()
  server = app.listen(0, "127.0.0.1")
  await new Promise((done) => server.once("listening", done))
  port = (server.address() as AddressInfo).port
}, 120_000)

afterAll(async () => {
  await new Promise((done) => server?.close(done))
  if (dir) rmSync(dir, { recursive: true, force: true })
})
beforeEach(() => {
  process.env.ACROPORA_ADMIN_DOOR_KEY = DOOR
  seen = []
})
afterEach(() => {
  delete process.env.ACROPORA_ADMIN_DOOR_KEY
  delete process.env.DISABLE_MEDUSA_ADMIN
})

/** Who asks, in the order of the answers below: nobody, a member of staff signed in, the OS's key, a key the shop does not know. */
const WHO: Asked[] = [{}, { session: true }, { key: API_KEY }, { key: "sk_wrong" }]
/**
 * THE SHOP WITHOUT THIS SETTING: the answers to each of `WHO`, the second list with DISABLE_MEDUSA_ADMIN. Read off this same router on the code
 * before the setting existed; a 500 is a service this test does not have, so the request got through to it.
 */
const AS_BEFORE: [string, string, number[], number[]][] = [
  ["GET", "/admin/orders", [401, 299, 299, 401], [401, 299, 299, 401]],
  ["GET", "/admin/users/me", [401, 299, 299, 401], [401, 299, 299, 401]],
  ["GET", "/admin/index/details", [401, 299, 299, 401], [401, 299, 299, 401]],
  ["GET", "/admin/private-files/private-1.csv", [401, 299, 299, 401], [401, 299, 299, 401]],
  ["POST", "/admin/invites/accept", [299, 299, 299, 299], [299, 299, 299, 299]],
  ["OPTIONS", "/admin/orders", [401, 299, 299, 401], [401, 299, 299, 401]],
  ["POST", "/auth/user/emailpass", [500, 500, 500, 500], [404, 404, 404, 404]],
  ["POST", "/auth/user/emailpass/register", [500, 500, 500, 500], [404, 404, 404, 404]],
  ["POST", "/auth/user/emailpass/reset-password", [400, 400, 400, 400], [404, 404, 404, 404]],
  ["POST", "/auth/user/emailpass/update", [401, 401, 401, 401], [404, 404, 404, 404]],
  ["GET", "/auth/user/google", [400, 400, 400, 400], [404, 404, 404, 404]],
  ["GET", "/auth/user/google/callback", [400, 400, 400, 400], [404, 404, 404, 404]],
  ["POST", "/auth/emailpass/user", [401, 401, 401, 401], [401, 401, 401, 401]],
  ["GET", "/auth/google/user", [500, 500, 500, 500], [500, 500, 500, 500]],
  ["POST", "/auth/customer/emailpass", [500, 500, 500, 500], [500, 500, 500, 500]],
  ["POST", "/auth/customer/emailpass/register", [500, 500, 500, 500], [500, 500, 500, 500]],
  ["POST", "/auth/customer/emailpass/reset-password", [400, 400, 400, 400], [400, 400, 400, 400]],
  ["GET", "/auth/customer/google", [500, 500, 500, 500], [500, 500, 500, 500]],
  ["POST", "/auth/session", [401, 401, 401, 401], [401, 401, 401, 401]],
  ["DELETE", "/auth/session", [401, 500, 401, 401], [401, 500, 401, 401]],
  ["POST", "/auth/token/refresh", [401, 500, 401, 401], [401, 500, 401, 401]],
  ["GET", "/cloud/auth", [200, 200, 200, 200], [200, 200, 200, 200]],
  ["POST", "/cloud/auth/users", [401, 400, 401, 401], [401, 400, 401, 401]],
  ["POST", "/auth/google/USER", [400, 400, 400, 400], [400, 400, 400, 400]],
  ["POST", "/auth/emailpass/User", [401, 401, 401, 401], [401, 401, 401, 401]],
  ["GET", "/auth/USER/google", [500, 500, 500, 500], [500, 500, 500, 500]],
  ["POST", "/auth/USER/emailpass", [404, 404, 404, 404], [404, 404, 404, 404]],
  ["GET", "/rbac/roles", [401, 299, 401, 401], [401, 299, 401, 401]],
  ["POST", "/rbac/roles", [401, 299, 401, 401], [401, 299, 401, 401]],
  ["GET", "/store/products", [400, 400, 400, 400], [400, 400, 400, 400]],
]

describe("a browser's admin sign-in", () => {
  it("opens /admin only with the door's header", async () => {
    expect(await ask("/admin/orders", { session: true, door: DOOR })).toBe(PASSED)
    expect(await ask("/admin/orders", { session: true })).toBe(404)
    expect(await ask("/admin/orders", { session: true, door: "b2".repeat(32) })).toBe(404)
    expect(await ask("/admin/orders", { session: true, door: DOOR.slice(1) })).toBe(404)
  })

  it.each(["/ADMIN/orders", "/admin/%6Frders", "/admin/orders/", "/admin/private-files/private-1.csv"])("%s too", async (url) => {
    expect(await ask(url, { session: true })).toBe(404)
  })

  it.each(["/rbac/roles", "/RBAC/roles/r1/users", "/rbac/me/permissions"])("opens %s only with the header", async (url) => {
    expect(await ask(url, { session: true })).toBe(404)
    expect(await ask(url, { session: true, door: DOOR })).toBe(PASSED)
  })

  it("a key the shop does not know changes nothing", async () => {
    expect(await ask("/admin/orders", { session: true, key: "sk_unknown" })).toBe(404)
    expect(await ask("/admin/orders", { session: true, key: "sk_unknown", door: DOOR })).toBe(PASSED)
  })

  it("the header stays on no guarded request, right or wrong, door or no door", async () => {
    await ask("/admin/orders", { session: true, door: DOOR })
    await ask("/admin/orders", { session: true, door: "b2".repeat(32) })
    await ask("/auth/customer/emailpass", { door: DOOR, method: "POST" })
    await ask("/cloud/auth/users", { door: DOOR, method: "POST" })
    delete process.env.ACROPORA_ADMIN_DOOR_KEY
    await ask("/admin/orders", { session: true, door: DOOR })
    expect(seen).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
})

describe("the secret API key", () => {
  it.each(["/admin/orders", "/admin/index/details", "/admin/search-indexes", "/admin/invites"])("reaches %s without the header", async (url) => {
    expect(await ask(url, { key: API_KEY })).toBe(PASSED)
    expect(await ask(url, { key: API_KEY, door: DOOR })).toBe(PASSED)
    delete process.env.ACROPORA_ADMIN_DOOR_KEY
    expect(await ask(url, { key: API_KEY })).toBe(PASSED)
  })
})

describe("the doors that make an admin or sign one in", () => {
  it.each([
    "/auth/user/emailpass",
    "/auth/%75ser/emailpass",
    "/AUTH/user/emailpass/",
    "/auth/user/emailpass/register",
    "/auth/user/emailpass/reset-password",
    "/auth/user/emailpass/update",
    "/auth/user/google",
    "/auth/google/user",
    "/auth/google/%75ser",
    "/auth/google/USER",
    "/auth/emailpass/User",
    "/auth/USER/google",
    "/auth/USER/google/callback",
    "/cloud/auth/users",
    "/admin/invites/accept",
  ])("%s is 404 without the header", async (url) => {
    expect(await ask(url, { method: "POST" })).toBe(404)
  })

  it("the sign-in answers through the door", async () => {
    expect(await ask("/auth/user/emailpass", { method: "POST", door: DOOR })).not.toBe(404)
  })

  it("the customer's sign-in needs no header", async () => {
    const open = await ask("/auth/customer/emailpass", { method: "POST" })
    delete process.env.ACROPORA_ADMIN_DOOR_KEY
    expect(await ask("/auth/customer/emailpass", { method: "POST" })).toBe(open)
    expect(open).not.toBe(404)
  })
})

describe("the setting", () => {
  it("not set: as before", async () => {
    delete process.env.ACROPORA_ADMIN_DOOR_KEY
    expect(adminDoorProblem(process.env)).toBeNull()
    expect(await ask("/admin/orders", { session: true })).toBe(PASSED)
    expect(await ask("/auth/user/emailpass", { method: "POST" })).not.toBe(404)
  })

  it.each(AS_BEFORE)("not set, %s %s: the answers of the shop without it, header or no header", async (method, url, open, switchedOff) => {
    delete process.env.ACROPORA_ADMIN_DOOR_KEY
    for (const door of [undefined, DOOR]) {
      const answers = () => Promise.all(WHO.map((who) => ask(url, { ...who, method, door })))
      delete process.env.DISABLE_MEDUSA_ADMIN
      expect(await answers()).toEqual(open)
      process.env.DISABLE_MEDUSA_ADMIN = "true"
      expect(await answers()).toEqual(switchedOff)
    }
  })

  it.each(["short", "A1".repeat(32), `${DOOR}0`, "g".repeat(64)])("a value that is not a key (%s) closes the door even for whoever sends it", async (value) => {
    process.env.ACROPORA_ADMIN_DOOR_KEY = value
    expect(await ask("/admin/orders", { session: true, door: value })).toBe(404)
    expect(await ask("/auth/user/emailpass", { method: "POST", door: value })).toBe(404)
    expect(await ask("/admin/orders", { key: API_KEY })).toBe(PASSED)
    expect(adminDoorProblem(process.env)).not.toContain(value)
  })

  it("DISABLE_MEDUSA_ADMIN is stronger than the header", async () => {
    process.env.DISABLE_MEDUSA_ADMIN = "true"
    expect(await ask("/auth/user/emailpass", { method: "POST", door: DOOR })).toBe(404)
  })
})
