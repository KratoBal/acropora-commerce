import { timingSafeEqual } from "node:crypto"

import type { AuthContext, MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * THE ADMIN'S OWN ADDRESS (card d36e5391). The admin screen is reached through a go-between that stands on the company's private network and puts
 * this header on every request. While `ACROPORA_ADMIN_DOOR_KEY` is set, whoever comes without it gets 404 at everything a person's
 * admin sign-in opens; the shop's customers, the webhooks and the secret API key of the OS do not come through here and see no change.
 *
 *   not set               as before: no door
 *   set, not a proper key closed for everybody, and `adminDoorProblem` says so in the log: a mistyped value must not leave the door open
 *
 * `DISABLE_MEDUSA_ADMIN` is the stronger one: with it the screen is off for the go-between too.
 */
export const ADMIN_DOOR_HEADER = "x-acropora-admin-door"
const KEY = /^[0-9a-f]{64}$/

const keyOf = (env: NodeJS.ProcessEnv): string => env.ACROPORA_ADMIN_DOOR_KEY?.trim() ?? ""

/** What is wrong with the setting, for the start's log; `null` when nothing is. Never the value. */
export const adminDoorProblem = (env: NodeJS.ProcessEnv): string | null =>
  keyOf(env) && !KEY.test(keyOf(env))
    ? "ACROPORA_ADMIN_DOOR_KEY is not 64 lower-case hex characters: the admin is closed for everybody until it is"
    : null

/** Whether the admin has an address of its own; without one everything stands at the shop's own address, as before. */
export const adminHasOwnAddress = (env: NodeJS.ProcessEnv = process.env): boolean => !!keyOf(env)

const came = new WeakSet<object>()

/**
 * Whether the request may see the admin's doors. The header is taken off at the first look, so nothing behind a guarded path can log it (a path without a
 * guard, the store's or `/auth/session`, still has it if the go-between sent it there); the answer is kept for the guards that ask again on the
 * same request.
 */
export const throughAdminDoor = (req: MedusaRequest, env: NodeJS.ProcessEnv = process.env): boolean => {
  const key = keyOf(env)
  const given = req.headers[ADMIN_DOOR_HEADER]
  delete req.headers[ADMIN_DOOR_HEADER]
  if (!key) return true
  if (KEY.test(key) && typeof given === "string") {
    const [right, sent] = [Buffer.from(key), Buffer.from(given)]
    if (right.length === sent.length && timingSafeEqual(right, sent)) came.add(req)
  }
  return came.has(req)
}

const notFound = (res: MedusaResponse) => {
  res.status(404).json({ type: "not_found", message: "Not found" })
}

/**
 * EVERYTHING UNDER `/admin`, after Medusa's own authentication: the secret API key passes from anywhere, and who has one is Medusa's answer
 * (`auth_context`), never this file's own reading of the request.
 */
export const adminBehindDoor = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  if (throughAdminDoor(req) || req.method === "OPTIONS") return next()
  const { auth_context } = req as MedusaRequest & { auth_context?: Partial<AuthContext> }
  if (auth_context?.actor_type === "api-key") return next()
  notFound(res)
}

/** The routes outside `/admin` that make or sign in an admin, or answer one, and are not password doors (those are `closePasswordDoors`). */
export const closedBehindDoor = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  if (throughAdminDoor(req) || req.method === "OPTIONS") return next()
  notFound(res)
}
