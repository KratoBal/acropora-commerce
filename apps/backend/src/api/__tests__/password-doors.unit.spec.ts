/**
 * THE PASSWORD DOORS THROUGH MEDUSA'S OWN ROUTER (card e619174d): the router, the auth routes and the password provider are Medusa's,
 * the guards are the `/auth/` rows of the shop's real `middlewares.ts`; the stores behind them are in memory. A test that only reads
 * which row names which guard stayed green while a %-encoded letter walked past every one of them.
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

import { CUSTOMER_DOOR_HEADER, CUSTOMER_DOOR_LABEL, DIRECT_CALLER_LIMITS } from "../direct-caller-limits"
import middlewares from "../middlewares"
import { signStorefrontCall } from "../storefront-call"

const SECRET = "s".repeat(40)
const RIGHT = "the-right-password"
const ADMIN = "admin@example.test"

type Identity = {
  id: string
  app_metadata: Record<string, unknown> | null
  provider_identities: { provider: string; entity_id: string; provider_metadata: Record<string, unknown> }[]
}

const identities = new Map<string, Identity>()
let checks = 0
const providersAsked: string[] = []
let provider: any

const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
/** HS256, as Medusa signs with `jwtSecret`. */
const sign = (claims: Record<string, unknown>) => {
  const unsigned = `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(claims)}`
  return `${unsigned}.${createHmac("sha256", SECRET).update(unsigned).digest("base64url")}`
}
const claimsOf = (answer: { text: string }) => JSON.parse(Buffer.from(JSON.parse(answer.text).token.split(".")[1], "base64url").toString())

const notFound = () => Object.assign(new Error("not found"), { type: "not_found" })
const byEmail = (entity_id: string) => identities.get(entity_id)
const store = {
  retrieve: async ({ entity_id }: { entity_id: string }) => {
    const identity = byEmail(entity_id)
    if (!identity) throw notFound()
    return structuredClone(identity)
  },
  create: async (data: { entity_id: string; provider_metadata: Record<string, unknown> }) => {
    const identity: Identity = {
      id: `auth_${identities.size + 1}`,
      app_metadata: null,
      provider_identities: [{ provider: "emailpass", entity_id: data.entity_id, provider_metadata: data.provider_metadata }],
    }
    identities.set(data.entity_id, identity)
    return structuredClone(identity)
  },
}

const auth = {
  authenticate: async (name: string, data: unknown) => {
    providersAsked.push(name)
    if (name !== "emailpass") return { success: false, error: "no such provider here" }
    checks++
    return provider.authenticate(data, store)
  },
  register: async (name: string, data: unknown) => {
    providersAsked.push(name)
    return provider.register(data, store)
  },
  listProviderIdentities: async ({ entity_id }: { entity_id: string }) => {
    const identity = byEmail(entity_id)
    if (!identity) return []
    return [
      {
        entity_id,
        auth_identity_id: identity.id,
        provider_metadata: identity.provider_identities[0].provider_metadata,
        auth_identity: structuredClone(identity),
      },
    ]
  },
  updateAuthIdentities: async ({ id, app_metadata }: { id: string; app_metadata: Record<string, unknown> }) => {
    for (const identity of identities.values()) if (identity.id === id) identity.app_metadata = app_metadata
  },
  retrieveAuthIdentity: async (id: string) => [...identities.values()].find((identity) => identity.id === id),
  consumePasswordResetToken: async () => undefined,
  listAuthMfa: async () => [],
  listAuthVerifications: async () => [],
}
const customers = {
  listCustomers: async ({ email }: { email: string }) =>
    email.startsWith("atvett") ? [{ id: "cus_unas", metadata: { unas_customer_id: "1" } }] : [],
}

const quiet = () => {}
const logger = { debug: quiet, info: quiet, warn: quiet, error: quiet, log: quiet, activity: () => "a", success: quiet, failure: quiet, progress: quiet }

let server: http.Server
let dir: string
let port = 0

const send = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; text: string }>((done, fail) => {
    const text = body === undefined ? "" : JSON.stringify(body)
    const request = http.request(
      { host: "127.0.0.1", port, method, path: url, headers: { "content-type": "application/json", "content-length": Buffer.byteLength(text), ...headers } },
      (response) => {
        let data = ""
        response.on("data", (chunk) => (data += chunk))
        response.on("end", () => done({ status: response.statusCode ?? 0, text: data }))
      }
    )
    request.on("error", fail)
    request.end(text)
  })

const signIn = (url: string, email: string, password: string, method = "POST") => send(method, url, { email, password })

/** `tries` wrong passwords, then the right one: the statuses, and how many passwords were really checked. */
const guess = async (url: string, email: string, tries: number, method = "POST") => {
  const before = checks
  const wrong: number[] = []
  for (let i = 0; i < tries; i++) wrong.push((await signIn(url, email, `wrong-${i}`, method)).status)
  const right = await signIn(url, email, RIGHT, method)
  return { wrong, right: right.status, checked: checks - before }
}

const addIdentity = async (email: string, app_metadata: Record<string, unknown> | null) => {
  await store.create({ entity_id: email, provider_metadata: { password: await provider.hashPassword(RIGHT) } })
  identities.get(email)!.app_metadata = app_metadata
}

beforeAll(async () => {
  const EmailPassAuthService = require("@medusajs/medusa/auth-emailpass").default.services[0]
  provider = new EmailPassAuthService({ logger }, { hashConfig: { logN: 4, r: 1, p: 1 } })

  dir = mkdtempSync(path.join(tmpdir(), "password-doors-"))
  mkdirSync(path.join(dir, "api"))
  ;(global as any).__doorRoutes = (middlewares.routes ?? []).filter((route) => String(route.matcher).startsWith("/auth/"))
  writeFileSync(path.join(dir, "api", "middlewares.js"), "exports.default = { routes: global.__doorRoutes }\n")

  const config = defineConfig({
    projectConfig: {
      databaseUrl: "postgres://none",
      http: { storeCors: "http://x", adminCors: "http://x", authCors: "http://x", jwtSecret: SECRET, cookieSecret: SECRET },
    },
  })
  configManager.loadConfig({ projectConfig: config, baseDir: dir } as never)
  const services: Record<string, unknown> = { logger, configModule: configManager.config, auth, customer: customers }
  const container = {
    resolve: (key: string) => {
      if (key in services) return services[key]
      throw new Error(`not in this test: ${key}`)
    },
  }

  const app = express()
  app.use((req: any, _res, next) => {
    req.scope = container
    next()
  })
  const medusaApi = path.join(path.dirname(require.resolve("@medusajs/medusa/package.json")), "dist", "api")
  await new ApiLoader({ app, sourceDir: [medusaApi, path.join(dir, "api")], container } as never).load()
  server = app.listen(0, "127.0.0.1")
  await new Promise((done) => server.once("listening", done))
  port = (server.address() as AddressInfo).port
  await addIdentity(ADMIN, { user_id: "user_admin" })
}, 120_000)

afterAll(async () => {
  delete process.env.DISABLE_MEDUSA_ADMIN
  await new Promise((done) => server?.close(done))
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe("the admin's sign-in is counted however its path is written", () => {
  it.each([
    ["as written", "/auth/user/emailpass"],
    ["with an encoded provider", "/auth/user/%65mailpass"],
    ["with an encoded actor", "/auth/%75ser/emailpass"],
    ["in capitals with a trailing slash", "/AUTH/user/emailpass/"],
  ])("%s: five checks, then 429 even for the right password", async (_name, url) => {
    const email = `admin-${url.length}-${url.charCodeAt(7)}@example.test`
    await addIdentity(email, { user_id: "user_x" })
    const answer = await guess(url, email, 8)
    expect(answer.wrong).toEqual([401, 401, 401, 401, 401, 429, 429, 429])
    expect(answer.right).toBe(429)
    expect(answer.checked).toBe(5)
  })

  it("the right password at the written door still signs the admin in", async () => {
    const answer = await signIn("/auth/user/emailpass", ADMIN, RIGHT)
    expect(answer.status).toBe(200)
    expect(claimsOf(answer)).toMatchObject({ actor_type: "user", actor_id: "user_admin" })
  })

  it.each([
    ["GET with a body", "GET", "/auth/user/emailpass"],
    ["HEAD with a body", "HEAD", "/auth/user/emailpass"],
    ["GET at the customer's door", "GET", "/auth/customer/emailpass"],
    ["PUT", "PUT", "/auth/user/emailpass"],
    ["an invented actor", "POST", "/auth/barmi/emailpass"],
    ["an actor in capitals", "POST", "/auth/User/emailpass"],
    ["the callback", "POST", "/auth/user/emailpass/callback"],
    ["the callback by GET", "GET", "/auth/customer/emailpass/callback"],
  ])("%s is 404 and no password is checked", async (_name, method, url) => {
    const before = checks
    const answer = await signIn(url, ADMIN, RIGHT, method)
    expect(answer.status).toBe(404)
    expect(checks).toBe(before)
  })
})

describe("the customer's door", () => {
  it("answers the right admin password byte for byte like a wrong one, and counts it", async () => {
    await addIdentity("fonok@example.test", { user_id: "user_boss" })
    const wrong = await signIn("/auth/customer/emailpass", "fonok@example.test", "wrong-password")
    const right = await signIn("/auth/customer/emailpass", "fonok@example.test", RIGHT)
    expect(wrong.status).toBe(401)
    expect(right).toEqual(wrong)
    const rest = await guess("/auth/customer/emailpass", "fonok@example.test", 8)
    expect(rest.wrong).toEqual(Array(8).fill(401))
    expect(rest.right).toBe(429)
  })

  it("does not let the password through when it cannot find out whose the address is", async () => {
    const lookup = auth.listProviderIdentities
    auth.listProviderIdentities = async () => {
      throw new Error("the store is down")
    }
    try {
      const before = checks
      const answer = await signIn("/auth/customer/emailpass", ADMIN, RIGHT)
      expect(answer.status).toBe(500)
      expect(checks).toBe(before)
    } finally {
      auth.listProviderIdentities = lookup
    }
  })

  it("signs in an admin who is a customer too", async () => {
    await addIdentity("mindketto@example.test", { user_id: "user_both", customer_id: "cus_both" })
    const answer = await signIn("/auth/customer/emailpass", "mindketto@example.test", RIGHT)
    expect(answer.status).toBe(200)
    expect(claimsOf(answer)).toMatchObject({ actor_type: "customer", actor_id: "cus_both" })
  })

  it("a sign-up, then the sign-in the storefront makes right after it, before the customer exists", async () => {
    const signUp = await signIn("/auth/customer/emailpass/register", "uj-vevo@example.test", RIGHT)
    expect(signUp.status).toBe(200)
    const then = await signIn("/auth/customer/emailpass", "uj-vevo@example.test", RIGHT)
    expect(then.status).toBe(200)
    expect(claimsOf(then)).toMatchObject({ actor_type: "customer", actor_id: "" })
  })

  it("an imported customer's address is still lower-cased on the way in (the UNAS step runs)", async () => {
    await addIdentity("atvett-belep@example.test", { customer_id: "cus_unas" })
    const answer = await signIn("/auth/customer/emailpass", "Atvett-Belep@Example.test", RIGHT)
    expect(answer.status).toBe(200)
  })

  it("Google is not a password door: the request reaches Medusa as before", async () => {
    providersAsked.length = 0
    const answer = await send("POST", "/auth/customer/google", {})
    expect(answer.status).not.toBe(404)
    expect(providersAsked).toEqual(["google"])
  })
})

describe("the two doors", () => {
  it("answer alike", async () => {
    await addIdentity("csak-vevo@example.test", { customer_id: "cus_only" })
    const wrong = await signIn("/auth/user/emailpass", "csak-vevo@example.test", "wrong-password")
    expect(wrong.status).toBe(401)
    expect(await signIn("/auth/user/emailpass", "csak-vevo@example.test", RIGHT)).toEqual(wrong)
    expect((await signIn("/auth/customer/emailpass", "csak-vevo@example.test", RIGHT)).status).toBe(200)
  })

  it("an address on both sides signs in at both", async () => {
    await addIdentity("ketto@example.test", { user_id: "user_two", customer_id: "cus_two" })
    const answer = await signIn("/auth/user/emailpass", "ketto@example.test", RIGHT)
    expect(answer.status).toBe(200)
    expect(claimsOf(answer)).toMatchObject({ actor_type: "user", actor_id: "user_two" })
  })
})

describe("a direct caller is counted by its own address", () => {
  const signed = () => ({
    [CUSTOMER_DOOR_HEADER]: signStorefrontCall(CUSTOMER_DOOR_LABEL, SECRET, Math.floor(Date.now() / 1000)),
  })
  const at = (url: string, email: string, headers: Record<string, string>, password = "wrong-password") =>
    send("POST", url, url.endsWith("reset-password") ? { identifier: email } : { email, password }, headers).then((answer) => answer.status)

  beforeAll(() => {
    process.env.STOREFRONT_REVALIDATE_SECRET = SECRET
  })
  afterAll(() => {
    delete process.env.STOREFRONT_REVALIDATE_SECRET
  })

  it("in one allowance, and a refused call takes none of the address's own tries", async () => {
    const caller = { "x-real-ip": "198.51.100.30" }
    const doors = ["/auth/customer/emailpass", "/auth/user/emailpass", "/auth/customer/emailpass/register", "/auth/customer/emailpass/reset-password"]
    for (let i = 0; i < DIRECT_CALLER_LIMITS.short.max; i++) expect(await at(doors[i % 4]!, `sok-${i}@example.test`, caller)).not.toBe(429)
    for (const door of [...doors, "/auth/user/emailpass/register"]) expect(await at(door, "utana@example.test", caller)).toBe(429)

    await addIdentity("vedett@example.test", { customer_id: "cus_safe" })
    for (let i = 0; i < 12; i++) expect(await at(doors[0]!, "vedett@example.test", caller)).toBe(429)
    expect(await at(doors[0]!, "vedett@example.test", { "x-real-ip": "198.51.100.31" }, RIGHT)).toBe(200)
    expect(await at(doors[0]!, "vedett@example.test", { ...caller, ...signed() }, RIGHT)).toBe(200)
  })

  it("a sign-in that succeeds is not counted", async () => {
    const caller = { "x-real-ip": "198.51.100.40" }
    for (let i = 0; i < DIRECT_CALLER_LIMITS.short.max + 5; i++) {
      const [door, owner] = i % 2 ? ["user", { user_id: `user_${i}` }] : ["customer", { customer_id: `cus_${i}` }]
      await addIdentity(`jo-${i}@example.test`, owner as Record<string, unknown>)
      expect(await at(`/auth/${door}/emailpass`, `jo-${i}@example.test`, caller, RIGHT)).toBe(200)
    }
  })
})

describe("sign-up, reset and update are guarded on the same paths", () => {
  it.each([
    "/auth/customer/emailpass/register",
    "/auth/user/emailpass/register",
    "/auth/user/%65mailpass/register",
    "/auth/customer/emailpass/register/",
  ])("%s refuses a short password and an imported customer's address", async (url) => {
    const short = await signIn(url, "rovid@example.test", "rovid")
    expect(short.status).toBe(400)
    const imported = await signIn(url, "atvett-vevo@example.test", RIGHT)
    expect(imported.status).toBe(409)
    expect(identities.has("rovid@example.test")).toBe(false)
    expect(identities.has("atvett-vevo@example.test")).toBe(false)
  })

  it("the admin's sign-up is counted per address", async () => {
    const statuses: number[] = []
    for (let i = 0; i < 7; i++) statuses.push((await signIn("/auth/user/emailpass/register", "sokszor@example.test", `${RIGHT}-${i}`)).status)
    expect(statuses.slice(5)).toEqual([429, 429])
    expect(statuses.slice(0, 5)).not.toContain(429)
  })

  it.each([
    ["/auth/barmi/emailpass/register", "POST"],
    ["/auth/barmi/emailpass/reset-password", "POST"],
    ["/auth/barmi/emailpass/update", "POST"],
    ["/auth/customer/emailpass/register", "GET"],
  ])("%s by %s is 404", async (url, method) => {
    const answer = await send(method, url, { email: "idegen@example.test", identifier: "idegen@example.test", password: RIGHT })
    expect(answer.status).toBe(404)
    expect(identities.has("idegen@example.test")).toBe(false)
  })

  it.each([
    ["customer", "/auth/customer/%65mailpass/reset-password"],
    ["user", "/auth/%75ser/emailpass/reset-password"],
  ])("the %s reset request is counted three times per address", async (actor, url) => {
    const statuses: number[] = []
    for (let i = 0; i < 5; i++) statuses.push((await send("POST", url, { identifier: `reset-${actor}@example.test` })).status)
    expect(statuses.slice(3)).toEqual([429, 429])
    expect(statuses.slice(0, 3)).not.toContain(429)
  })

  it.each(["user", "customer"])("the %s's new password from a reset link needs the length", async (actor) => {
    await addIdentity(`link-${actor}@example.test`, {})
    const token = sign({ actor_type: actor, entity_id: `link-${actor}@example.test`, purpose: "reset", jti: "j1" })
    const answer = await send("POST", `/auth/${actor}/%65mailpass/update`, { password: "rovid" }, { authorization: `Bearer ${token}` })
    expect(answer.status).toBe(400)
    expect(JSON.parse(answer.text).message).toContain("at least 10")
  })
})

/*
  ONE SPELLING OF AN ADDRESS. What must fail: a new password kept under the spelling it was typed in; a sign-in or a reset that misses it from another
  spelling; an identity made earlier under a capital letter no longer signing in as it is typed.
*/
describe("one address, one spelling", () => {
  it("a sign-up is kept in lower case, and any spelling signs in to it", async () => {
    expect((await signIn("/auth/customer/emailpass/register", " Irasmod@Example.Test", RIGHT)).status).toBe(200)
    expect([...identities.keys()].filter((key) => key.toLowerCase().includes("irasmod"))).toEqual(["irasmod@example.test"])
    for (const typed of ["irasmod@example.test", "IRASMOD@example.test"]) expect((await signIn("/auth/customer/emailpass", typed, RIGHT)).status).toBe(200)
    // a second sign-up under another spelling meets the first, and its other password makes no second one
    expect((await signIn("/auth/customer/emailpass/register", "IRASMOD@example.test", "another-long-password")).status).toBe(401)
    expect([...identities.keys()].filter((key) => key.toLowerCase().includes("irasmod"))).toHaveLength(1)
  })

  it("the admin's door keeps a sign-up in lower case too", async () => {
    await signIn("/auth/user/emailpass/register", "Masik.Irasmod@Example.test", RIGHT)
    expect(identities.has("masik.irasmod@example.test")).toBe(true)
  })

  it("one made earlier under a capital letter still signs in as it is typed", async () => {
    await addIdentity("Regi@Example.test", { customer_id: "cus_regi" })
    expect((await signIn("/auth/customer/emailpass", "Regi@Example.test", RIGHT)).status).toBe(200)
  })
})

describe("Medusa's own address verification", () => {
  it.each([
    ["POST", "/auth/verification/request"],
    ["POST", "/auth/verification/confirm"],
    ["GET", "/auth/verification/request"],
    ["POST", "/AUTH/Verification/request/"],
  ])("%s %s is closed", async (method, url) => {
    const answer = await send(method, url, { entity_id: ADMIN, code: "x" })
    expect(answer).toEqual({ status: 404, text: JSON.stringify({ type: "not_found", message: "Not found" }) })
  })
})

describe("DISABLE_MEDUSA_ADMIN closes the admin's doors with its screen", () => {
  afterEach(() => {
    delete process.env.DISABLE_MEDUSA_ADMIN
  })

  it.each([
    ["POST", "/auth/user/emailpass"],
    ["POST", "/auth/user/emailpass/register"],
    ["POST", "/auth/user/emailpass/reset-password"],
    ["GET", "/auth/user/providers"],
    ["POST", "/auth/%75ser/emailpass"],
  ])("%s %s is 404 when it is exactly \"true\"", async (method, url) => {
    process.env.DISABLE_MEDUSA_ADMIN = "true"
    const before = checks
    const answer = await send(method, url, { email: ADMIN, identifier: ADMIN, password: RIGHT })
    expect(answer.status).toBe(404)
    expect(checks).toBe(before)
  })

  it("the customer's door stays open, and another value closes nothing", async () => {
    await addIdentity("marad@example.test", { customer_id: "cus_1" })
    process.env.DISABLE_MEDUSA_ADMIN = "true"
    expect((await signIn("/auth/customer/emailpass", "marad@example.test", RIGHT)).status).toBe(200)
    await addIdentity("admin-marad@example.test", { user_id: "user_2" })
    process.env.DISABLE_MEDUSA_ADMIN = "TRUE"
    expect((await signIn("/auth/user/emailpass", "admin-marad@example.test", RIGHT)).status).toBe(200)
  })
})
