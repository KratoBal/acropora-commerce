/**
 * A SIGN-IN THAT NO LONGER STANDS, THROUGH MEDUSA'S OWN ROUTER (task munkamenet-ervenyesseg): the router, the authentication and the
 * routes are Medusa's, the guard is the one mounted in the shop's real `middlewares.ts`, and the date of a password is read by Medusa's
 * own password provider. Only the stores are in memory. `/probe` paths are this test's own routes, one behind each kind of door.
 */
import { createHmac } from "node:crypto"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import path from "node:path"

import { configManager } from "@medusajs/framework/config"
import { ApiLoader } from "@medusajs/framework/http"
import { defineConfig } from "@medusajs/framework/utils"
import express from "express"

import middlewares from "../middlewares"
import { refuseStaleSignIn } from "../refuse-stale-sign-in"

const SECRET = "s".repeat(40)
const now = () => Math.floor(Date.now() / 1000)

type Identity = {
  id: string
  app_metadata: Record<string, unknown> | null
  provider_identities: { provider: string; entity_id: string; provider_metadata: Record<string, unknown> }[]
}
let identities: Identity[] = []
let reads = 0
let broken = false
const providers: Record<string, { getCredentialsUpdatedAt?: (identity: unknown) => Date | null }> = { google: {} }

const auth = {
  listAuthIdentities: async ({ id }: { id: string }) => {
    reads++
    if (broken) throw new Error("the database does not answer")
    return structuredClone(identities.filter((identity) => identity.id === id))
  },
  listProviderIdentities: async ({ auth_identity_id, provider }: { auth_identity_id: string; provider?: string }) =>
    identities
      .filter((identity) => identity.id === auth_identity_id)
      .flatMap((identity) => identity.provider_identities)
      .filter((way) => !provider || way.provider === provider),
  getCredentialsUpdatedAt: async (provider: string, identity: unknown) =>
    providers[provider]?.getCredentialsUpdatedAt?.(identity) ?? null,
  retrieveAuthIdentity: async (id: string) => identities.find((identity) => identity.id === id),
  listAuthMfa: async () => [],
}

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
const sign = (claims: Record<string, unknown>, secret = SECRET) => {
  const unsigned = `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}`
  return `${unsigned}.${createHmac("sha256", secret).update(unsigned).digest("base64url")}`
}
const customer = (more: Record<string, unknown> = {}) => ({
  actor_id: "cus_1",
  actor_type: "customer",
  auth_identity_id: "auth_c",
  auth_provider: "emailpass",
  iat: now() - 3600,
  exp: now() + 3600,
  ...more,
})
const admin = (more: Record<string, unknown> = {}) =>
  customer({ actor_id: "user_1", actor_type: "user", auth_identity_id: "auth_a", ...more })

/** The session store of the test: what the cookie `sid` names. */
const sessions = new Map<string, { auth_context?: unknown }>()
/** the session of the last request */
let kept: { auth_context?: unknown } = {}
let scope: () => { resolve: (key: string) => unknown }
let server: http.Server
let dir: string
let port = 0

const ask = async (
  url: string,
  signIn: { token?: Record<string, unknown>; session?: Record<string, unknown>; key?: boolean; header?: string } = {},
  method = "GET"
) => {
  sessions.clear()
  if (signIn.session) sessions.set("1", { auth_context: signIn.session })
  const response = await fetch(`http://127.0.0.1:${port}${url}`, {
    method,
    headers: {
      "x-publishable-api-key": "pk_test",
      ...(signIn.session ? { cookie: "sid=1" } : {}),
      ...(signIn.token ? { authorization: `Bearer ${sign(signIn.token)}` } : {}),
      ...(signIn.key ? { authorization: "Basic sk_test" } : {}),
      ...(signIn.header ? { authorization: signIn.header } : {}),
    },
  })
  const text = await response.text()
  return { status: response.status, body: text.startsWith("{") ? JSON.parse(text) : text }
}

const passwordChanged = (id: string, at: number) => {
  identities.find((identity) => identity.id === id)!.provider_identities[0].provider_metadata.password_updated_at = new Date(
    at * 1000
  ).toISOString()
}

beforeEach(() => {
  reads = 0
  broken = false
  identities = [
    {
      id: "auth_c",
      app_metadata: { customer_id: "cus_1" },
      provider_identities: [
        { provider: "emailpass", entity_id: "a@example.test", provider_metadata: {} },
        { provider: "google", entity_id: "g1", provider_metadata: {} },
      ],
    },
    {
      id: "auth_a",
      app_metadata: { user_id: "user_1" },
      provider_identities: [{ provider: "emailpass", entity_id: "b@example.test", provider_metadata: {} }],
    },
  ]
})

beforeAll(async () => {
  const quiet = () => {}
  const logger = { debug: quiet, info: quiet, warn: quiet, error: quiet, log: quiet, activity: () => "a", success: quiet, failure: quiet, progress: quiet }
  const EmailPassAuthService = require("@medusajs/medusa/auth-emailpass").default.services[0]
  providers.emailpass = new EmailPassAuthService({ logger }, {})

  dir = mkdtempSync(path.join(tmpdir(), "stale-sign-in-"))
  const probe = (url: string, auth = true, answer = "{ actor: req.auth_context?.actor_id ?? null }") => {
    mkdirSync(path.join(dir, "api", url), { recursive: true })
    writeFileSync(
      path.join(dir, "api", url, "route.js"),
      `${auth ? "" : "exports.AUTHENTICATE = false\n"}exports.GET = (req, res) => res.json(${answer})\n`
    )
  }
  probe("store/probe")
  probe("store/customers/me/probe")
  probe("admin/probe")
  probe("admin/open-probe", false)
  probe("auth/probe", true, "{ token: !!req.headers.authorization }")
  ;(global as any).__staleRoutes = (middlewares.routes ?? []).filter((route) =>
    (route.middlewares ?? []).includes(refuseStaleSignIn as never)
  )
  writeFileSync(path.join(dir, "api", "middlewares.js"), "exports.default = { routes: global.__staleRoutes }\n")

  const config = defineConfig({
    projectConfig: {
      databaseUrl: "postgres://none",
      http: { storeCors: "http://x", adminCors: "http://x", authCors: "http://x", jwtSecret: SECRET, cookieSecret: SECRET },
    },
  })
  configManager.loadConfig({ projectConfig: config, baseDir: dir } as never)
  const services: Record<string, unknown> = {
    logger,
    configModule: configManager.config,
    auth,
    api_key: { authenticate: async () => ({ id: "apk_1" }) },
    query: { graph: async () => ({ data: [{ id: "pk", token: "pk_test", revoked_at: null, sales_channels_link: [] }] }) },
  }
  const container = {
    resolve: (key: string) => {
      if (key in services) return services[key]
      throw new Error(`not in this test: ${key}`)
    },
  }
  scope = () => container
  const app = express()
  app.use((req: any, _res, next) => {
    req.scope = container
    req.session = kept = sessions.get("1") ?? {}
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

it("the guard stands in front of the three doors", () => {
  expect((global as any).__staleRoutes.map((route: { matcher: string; method?: string }) => [route.matcher, route.method])).toEqual([
    ["/admin", undefined],
    ["/store", undefined],
    ["/auth", undefined],
  ])
})

const ME = "/store/customers/me/probe"
const ways = [
  ["token", (claims: Record<string, unknown>) => ({ token: claims })],
  ["session", (claims: Record<string, unknown>) => ({ session: claims })],
] as const

describe.each(ways)("a customer's %s", (_name, by) => {
  it("stands while nothing changed", async () => {
    expect(await ask(ME, by(customer()))).toEqual({ status: 200, body: { actor: "cus_1" } })
    expect(await ask("/store/probe", by(customer()))).toEqual({ status: 200, body: { actor: "cus_1" } })
  })

  it("ends with the password's change; one made in the same second or after it stands", async () => {
    const at = now() - 100
    passwordChanged("auth_c", at)
    expect((await ask(ME, by(customer({ iat: at - 1 })))).status).toBe(401)
    // a route open to visitors goes on as for a visitor
    expect(await ask("/store/probe", by(customer({ iat: at - 1 })))).toEqual({ status: 200, body: { actor: null } })
    expect((await ask(ME, by(customer({ iat: at })))).status).toBe(200)
    expect((await ask(ME, by(customer({ iat: undefined })))).status).toBe(401)
  })

  it("ends when its identity is gone, or when only its own way of signing in is", async () => {
    identities[0].provider_identities.shift()
    expect((await ask(ME, by(customer()))).status).toBe(401)
    expect((await ask(ME, by(customer({ auth_provider: "google" })))).status).toBe(200)
    identities = identities.filter(({ id }) => id !== "auth_c")
    expect((await ask(ME, by(customer({ auth_provider: "google" })))).status).toBe(401)
    expect((await ask("/store/probe", by(customer()))).body).toEqual({ actor: null })
  })

  it("ends when the identity stands but is no longer this customer's (one address, customer and staff)", async () => {
    identities[0].app_metadata = { user_id: "user_9" }
    expect((await ask(ME, by(customer()))).status).toBe(401)
    identities[0].app_metadata = { customer_id: "cus_2" }
    expect((await ask(ME, by(customer()))).status).toBe(401)
  })

  it("a sign-up's own, not yet a customer's, is not taken away", async () => {
    identities[0].app_metadata = null
    const answer = await ask("/auth/token/refresh", by(customer({ actor_id: "" })), "POST")
    // past the guard and the authentication: the stock route is reached (its own checks are not this test's)
    expect(answer.body?.message).not.toBe("Unauthorized")
    expect(reads).toBe(1)
  })

  it("a password change does not end a Google sign-in", async () => {
    passwordChanged("auth_c", now())
    expect((await ask(ME, by(customer({ auth_provider: "google" })))).status).toBe(200)
  })

  it("without a named way every way counts", async () => {
    expect((await ask(ME, by(customer({ auth_provider: undefined })))).status).toBe(200)
    passwordChanged("auth_c", now())
    expect((await ask(ME, by(customer({ auth_provider: undefined })))).status).toBe(401)
  })

  it("a read that fails lets nobody through, not even as a visitor", async () => {
    broken = true
    expect((await ask(ME, by(customer()))).status).toBe(500)
    expect((await ask("/store/probe", by(customer()))).status).toBe(500)
  })
})

describe.each(ways)("an admin's %s", (_name, by) => {
  it("stands while the admin does", async () => {
    expect(await ask("/admin/probe", by(admin()))).toEqual({ status: 200, body: { actor: "user_1" } })
    // met twice on the request, read once
    expect(reads).toBe(1)
  })

  it.each([
    ["the admin was removed", () => (identities = identities.filter(({ id }) => id !== "auth_a"))],
    ["the identity lives on as a customer's", () => (identities[1].app_metadata = { customer_id: "cus_5" })],
    ["the password changed", () => passwordChanged("auth_a", now())],
  ])("401 once %s", async (_why, change) => {
    change()
    expect(await ask("/admin/probe", by(admin()))).toEqual({ status: 401, body: { message: "Unauthorized" } })
  })
})

describe("one identity, a customer and staff at once", () => {
  const both = (by: (claims: Record<string, unknown>) => Parameters<typeof ask>[1]) => ({
    me: () => ask(ME, by(customer())),
    staff: () => ask("/admin/probe", by(admin({ auth_identity_id: "auth_c" }))),
  })
  it.each(ways)("by %s: each side ends with its own account", async (_name, by) => {
    identities[0].app_metadata = { customer_id: "cus_1", user_id: "user_1" }
    const side = both(by)
    expect([(await side.me()).status, (await side.staff()).status]).toEqual([200, 200])
    // the customer account is deleted: the identity stays, only the customer is taken off it
    identities[0].app_metadata = { user_id: "user_1" }
    expect([(await side.me()).status, (await side.staff()).status]).toEqual([401, 200])
    identities[0].app_metadata = { customer_id: "cus_1" }
    expect([(await side.me()).status, (await side.staff()).status]).toEqual([200, 401])
  })
})

describe("a customer's session has an end of its own", () => {
  // the session cookie is shared with the admin and lives 30 days (medusa-config): a customer's sign-in still ends at its 24 hours
  it("ends with the token it was made from, however often it is used", async () => {
    expect((await ask(ME, { session: customer({ iat: now() - 90_000, exp: now() - 3600 }) })).status).toBe(401)
    expect((await ask(ME, { session: customer({ exp: now() - 1 }) })).status).toBe(401)
    expect((await ask("/store/probe", { session: customer({ exp: now() - 1 }) })).body).toEqual({ actor: null })
  })

  it("the stale one is taken out of the store, the live one stays", async () => {
    await ask(ME, { session: customer({ exp: now() - 1 }) })
    expect(sessions.get("1")).toEqual({})
    await ask(ME, { session: customer() })
    expect(sessions.get("1")?.auth_context).toMatchObject({ actor_id: "cus_1" })
  })

  it("a stale session beside a live token: the token decides", async () => {
    expect((await ask(ME, { session: customer({ exp: now() - 1 }), token: customer() })).status).toBe(200)
  })
})

/** MI PIROSÍT: ha az admin 24 óránként újra belépne; vagy ha a gördülő süti a jelszócserét, a törlést vagy az elvett jogot is túlélné. */
describe("an admin's session lives on while it is used", () => {
  const old = () => admin({ iat: now() - 90_000, exp: now() - 3600 })

  it("past its token's end it still opens the admin, and stays in the store", async () => {
    expect(await ask("/admin/probe", { session: old() })).toEqual({ status: 200, body: { actor: "user_1" } })
    expect(sessions.get("1")?.auth_context).toMatchObject({ actor_id: "user_1" })
    // met twice on the request, read once
    expect(reads).toBe(1)
  })

  it("an admin's token past its end opens nothing", async () => {
    expect((await ask("/admin/probe", { token: old() })).status).toBe(401)
  })

  it.each([
    ["the admin was removed", () => (identities = identities.filter(({ id }) => id !== "auth_a"))],
    ["the identity lives on as a customer's", () => (identities[1].app_metadata = { customer_id: "cus_5" })],
    ["the password changed", () => passwordChanged("auth_a", now())],
  ])("401 and out of the store once %s", async (_why, change) => {
    change()
    expect((await ask("/admin/probe", { session: old() })).status).toBe(401)
    expect(sessions.get("1")).toEqual({})
  })

  it("what the namespace read is rolling only when it is the session's own", async () => {
    const run = async (auth_context: Record<string, unknown>, session?: Record<string, unknown>) => {
      const req = { headers: {}, session: session ? { auth_context: session } : {}, baseUrl: "/admin", auth_context, scope: scope() }
      const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
      const next = jest.fn()
      await refuseStaleSignIn(req as never, res as never, next)
      return [res.status.mock.calls[0]?.[0] ?? null, next.mock.calls.length]
    }
    const session = old()
    // a copy of the session's claims (2.25 hands one on)
    expect(await run({ ...session }, session)).toEqual([null, 1])
    // another sign-in's claims beside the session: a token's, strict
    expect(await run(admin({ exp: now() - 1 }), session)).toEqual([401, 0])
    // a customer's session makes nothing roll
    const spent = customer({ exp: now() - 1 })
    expect(await run({ ...spent }, spent)).toEqual([401, 0])
  })
})

describe("the doors under /auth", () => {
  it("a stale token does not reach the route, a live one does", async () => {
    expect((await ask("/auth/probe", { token: customer() })).body).toEqual({ token: true })
    passwordChanged("auth_c", now())
    expect((await ask("/auth/probe", { token: customer() })).body).toEqual({ token: false })
  })
  it("a stale token makes no session", async () => {
    passwordChanged("auth_c", now())
    expect((await ask("/auth/session", { token: customer() }, "POST")).status).toBe(401)
  })
  it("a live one does, and the session keeps the token's end", async () => {
    const claims = customer()
    expect((await ask("/auth/session", { token: claims }, "POST")).status).toBe(200)
    expect(kept).toMatchObject({ auth_context: { iat: claims.iat, exp: claims.exp } })
  })
})

it("what the namespace read is judged for itself, whatever object it is (2.25 hands on a copy)", async () => {
  const run = async (auth_context: Record<string, unknown>) => {
    const req = { headers: {}, session: {}, baseUrl: "/admin", auth_context, scope: scope() }
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
    const next = jest.fn()
    await refuseStaleSignIn(req as never, res as never, next)
    return [res.status.mock.calls[0]?.[0] ?? null, next.mock.calls.length]
  }
  expect(await run(admin())).toEqual([null, 1])
  expect(await run(admin({ exp: now() - 1 }))).toEqual([401, 0])
})

describe("what the guard leaves alone", () => {
  it("the secret key, without a read", async () => {
    expect(await ask("/admin/probe", { key: true })).toEqual({ status: 200, body: { actor: "apk_1" } })
    expect(reads).toBe(0)
  })
  it("a visitor, without a read", async () => {
    expect(await ask("/store/probe")).toEqual({ status: 200, body: { actor: null } })
    expect((await ask("/admin/probe")).status).toBe(401)
    expect(reads).toBe(0)
  })
  it("a token that names no identity (the reset link's own) and one of another secret, without a read", async () => {
    const link = { entity_id: "a@example.test", provider: "emailpass", actor_type: "customer", iat: now() - 60, exp: now() + 60 }
    // the route behind it still gets the link's token
    expect(await ask("/auth/probe", { token: link })).toEqual({ status: 200, body: { token: true } })
    await ask(ME, { header: `Bearer ${sign(customer(), "x".repeat(40))}` })
    expect(reads).toBe(0)
  })
  it("an admin path that asks for no sign-in", async () => {
    expect((await ask("/admin/open-probe")).status).toBe(200)
  })
})
