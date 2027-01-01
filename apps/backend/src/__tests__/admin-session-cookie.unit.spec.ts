/**
 * THE ADMIN'S SESSION, AS THE BROWSER AND REDIS SEE IT: Medusa's own express loader, with its own Redis session store and the
 * `sessionOptions` of the shop's `medusa-config.ts`; only the Redis client is in memory, 127.0.0.1. What must fail: the cookie back
 * to Medusa's default (10 hours, not renewed), which signs the admin out in the browser whatever the server keeps; the server
 * forgetting the session before the browser drops the cookie; or a visitor without a session getting a cookie.
 */
import http from "node:http"
import type { AddressInfo } from "node:net"

import { configManager } from "@medusajs/framework/config"
import express from "express"

const mockKeys = new Map<string, string>()
/** how long Redis was told to keep a key, in seconds: at each write and at each renewal */
const mockKept: number[] = []
jest.mock("redis", () => ({
  createClient: () => ({
    on: () => {},
    connect: async () => {},
    get: async (key: string) => mockKeys.get(key) ?? null,
    set: async (key: string, value: string, options: { expiration: { value: number } }) => {
      mockKeys.set(key, value)
      mockKept.push(options.expiration.value)
    },
    expire: async (_key: string, seconds: number) => void mockKept.push(seconds),
    del: async (key: string) => void mockKeys.delete(key),
  }),
}))

const sessionOptions = () => {
  let config: any
  jest.isolateModules(() => {
    config = require("../../medusa-config")
  })
  return config.projectConfig.sessionOptions
}

const hoursLeft = (cookie: string | null) => (cookie ? (new Date(/Expires=([^;]+)/i.exec(cookie)![1]).getTime() - Date.now()) / 3_600_000 : null)
const MORE_THAN = 29 * 24

let server: http.Server
let base = ""

beforeAll(async () => {
  configManager.loadConfig({
    projectConfig: {
      projectConfig: {
        databaseUrl: "postgres://none",
        redisUrl: "redis://none",
        http: { cookieSecret: "c".repeat(32), jwtSecret: "j".repeat(32) },
        sessionOptions: sessionOptions(),
      },
    },
    baseDir: __dirname,
  } as never)
  const quiet = () => {}
  const logger = { debug: quiet, info: quiet, warn: quiet, error: quiet, http: quiet, log: quiet, shouldLog: () => false }
  const { expressLoader } = require(require.resolve("@medusajs/framework/http").replace(/index\.js$/, "express-loader.js"))
  const app = express()
  await expressLoader({ app, container: { resolve: () => logger } })
  app.post("/sign-in", (req: any, res) => {
    req.session.auth_context = { actor_id: "user_1" }
    res.json({})
  })
  app.get("/probe", (req: any, res) => res.json({ actor: req.session?.auth_context?.actor_id ?? null }))
  server = app.listen(0, "127.0.0.1")
  await new Promise((done) => server.once("listening", done))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
}, 120_000)

afterAll(async () => {
  await new Promise((done) => server?.close(done))
})

it("the sign-in lasts longer than a day in the browser and in Redis, a later request renews it, a visitor gets nothing", async () => {
  const https = { "x-forwarded-proto": "https" }
  const signedIn = (await fetch(`${base}/sign-in`, { method: "POST", headers: https })).headers.get("set-cookie")
  expect(hoursLeft(signedIn)).toBeGreaterThan(MORE_THAN)
  expect(mockKept.length).toBeGreaterThan(0)

  const later = await fetch(`${base}/probe`, { headers: { ...https, cookie: signedIn!.split(";")[0] } })
  expect((await later.json()).actor).toBe("user_1")
  expect(hoursLeft(later.headers.get("set-cookie"))).toBeGreaterThan(MORE_THAN)
  for (const seconds of mockKept) expect(seconds).toBeGreaterThan(MORE_THAN * 3600)

  expect((await fetch(`${base}/probe`, { headers: https })).headers.get("set-cookie")).toBeNull()
  expect(mockKeys.size).toBe(1)
})
