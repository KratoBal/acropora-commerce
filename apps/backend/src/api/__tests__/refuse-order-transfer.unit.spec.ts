/**
 * THE ORDER TRANSFER AND THE STOCK RETURN THROUGH MEDUSA'S OWN ROUTER (card 39812cc5): the router, the publishable-key gate, the sign-in check and the
 * routes are Medusa's, the refusals are the `/store/orders` and `/store/returns` rows of the shop's real `middlewares.ts`. A request that reaches
 * Medusa's route runs a workflow, which finds no database here and logs an error: a refused request logs none.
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

const SECRET = "s".repeat(40)
const base64url = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
/** A signed-in customer's token, HS256 as Medusa signs with `jwtSecret`. */
const customerToken = () => {
  const unsigned = `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url({ actor_id: "cus_1", actor_type: "customer", auth_identity_id: "auth_1", app_metadata: {} })}`
  return `${unsigned}.${createHmac("sha256", SECRET).update(unsigned).digest("base64url")}`
}

const errors: string[] = []
const quiet = () => {}
const logger = { debug: quiet, info: quiet, warn: quiet, error: (e: unknown) => errors.push(String((e as Error)?.message ?? e)), log: quiet, activity: () => "a", success: quiet, failure: quiet, progress: quiet }
const query = {
  graph: async ({ entity }: { entity: string }) => ({
    data: entity === "api_key" ? [{ id: "apk_1", token: "pk_test", revoked_at: null, sales_channels_link: [] }] : [],
  }),
}

let server: http.Server
let dir: string
let port = 0

const send = (method: string, url: string, signedIn = true) =>
  new Promise<{ status: number; text: string }>((done, fail) => {
    // the body each step takes, so a request that got past the refusal would reach the workflow
    const text = JSON.stringify(/returns/i.test(url) ? { order_id: "order_1", items: [{ id: "item_1", quantity: 1 }] } : /accept|decline/i.test(url) ? { token: "a-token" } : {})
    const headers: Record<string, string> = { "content-type": "application/json", "content-length": String(Buffer.byteLength(text)), "x-publishable-api-key": "pk_test" }
    if (signedIn) headers.authorization = `Bearer ${customerToken()}`
    const request = http.request({ host: "127.0.0.1", port, method, path: url, headers }, (response) => {
      let data = ""
      response.on("data", (chunk) => (data += chunk))
      response.on("end", () => done({ status: response.statusCode ?? 0, text: data }))
    })
    request.on("error", fail)
    request.end(text)
  })

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "order-transfer-"))
  mkdirSync(path.join(dir, "api"))
  ;(global as any).__orderRoutes = (middlewares.routes ?? []).filter((route) => /^\/store\/(orders|returns)/.test(String(route.matcher)))
  writeFileSync(path.join(dir, "api", "middlewares.js"), "exports.default = { routes: global.__orderRoutes }\n")

  const config = defineConfig({
    projectConfig: {
      databaseUrl: "postgres://none",
      http: { storeCors: "http://x", adminCors: "http://x", authCors: "http://x", jwtSecret: SECRET, cookieSecret: SECRET },
    },
  })
  configManager.loadConfig({ projectConfig: config, baseDir: dir } as never)
  const services: Record<string, unknown> = { logger, configModule: configManager.config, query }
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
}, 120_000)

afterAll(async () => {
  await new Promise((done) => server?.close(done))
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe("Medusa's order transfer is refused", () => {
  it.each(
    ["request", "accept", "decline", "cancel"].flatMap((step) => [
      `/store/orders/order_1/transfer/${step}`,
      `/store/orders/order_%31/transfer/${step}/`,
      `/STORE/orders/order_1/TRANSFER/${step}`,
    ])
  )("POST %s is 404 for a signed-in customer and never reaches Medusa's route", async (url) => {
    errors.length = 0
    const answer = await send("POST", url)
    expect(answer.status).toBe(404)
    expect(JSON.parse(answer.text).message).toBe("Order transfer is not available in this shop.")
    expect(errors).toEqual([])
  })

  it.each([
    ["GET", "/store/orders/order_1/transfer/request", true],
    ["POST", "/store/orders/order_1/transfer", true],
    ["POST", "/store/orders/order_1/transfer/request", false],
    ["POST", "/store/orders/order_1/transfer/accept", false],
  ] as const)("%s %s (signed in: %s) is refused the same way", async (method, url, signedIn) => {
    const answer = await send(method, url, signedIn)
    expect(answer.status).toBe(404)
    expect(JSON.parse(answer.text).message).toBe("Order transfer is not available in this shop.")
  })
})

describe("Medusa's own return is refused", () => {
  it.each(["/store/returns", "/store/returns/", "/STORE/Returns"])("POST %s is 404, signed in or not, and never reaches Medusa's route", async (url) => {
    for (const signedIn of [true, false]) {
      errors.length = 0
      const answer = await send("POST", url, signedIn)
      expect(answer.status).toBe(404)
      expect(JSON.parse(answer.text).message).toBe("Returns are not opened through this route in this shop.")
      expect(errors).toEqual([])
    }
  })

  it("the return reasons stay readable (another path, not under the refusal)", async () => {
    const answer = await send("GET", "/store/return-reasons")
    expect(answer.status).not.toBe(404)
  })
})
