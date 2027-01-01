import { randomBytes } from "node:crypto"

import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

import { throughAdminDoor } from "./admin-door"

/**
 * THE PASSWORD DOORS UNDER `/auth` (card e619174d; barracuda's sheet 86190).
 *
 * Medusa serves them with PARAMETERS (`/auth/:actor_type/:auth_provider` and its `register`, `reset-password`, `update`), decoded,
 * and the sign-in answers GET as well as POST. A guard bound to the written path `/auth/user/emailpass` misses every other way of
 * writing it (a %-encoded letter, another method, an invented actor) while the route still checks the password. So the guards are
 * bound to the same parameterised paths as the route, and decide from the same decoded parameters:
 *
 *   closePasswordDoors   every method and sub-path: a password door is POST, for `user` or `customer`; anything else is 404
 *   atAdminDoor ...      a guard for one side only, chosen by the decoded actor
 *
 * WHY NOT `requireActorAssociation`: it refuses a sign-in without a customer at the customer's door, and that is exactly what the
 * storefront does right after a sign-up, before the customer exists (`completeLogin`). `hideAdminPassword` closes the one thing it
 * was wanted for.
 */
const PASSWORD_PROVIDER = "emailpass"
const PASSWORD_ACTORS = ["user", "customer"]
/** What Medusa serves under a password door, compared as the router does: case-insensitive, a trailing slash allowed. */
const PASSWORD_PATHS = ["", "/register", "/reset-password", "/update"]

type Guard = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => unknown

/** `DISABLE_MEDUSA_ADMIN` closes the admin screen (medusa-config.ts), and with it every admin door under `/auth`; so does a missing pass of `admin-door.ts`. */
const adminScreenOff = (env: NodeJS.ProcessEnv) => env.DISABLE_MEDUSA_ADMIN === "true"

/** Mounted without a method, so it sees every method and every sub-path of `/auth/:actor_type/:auth_provider`. */
export const closePasswordDoors = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  // asked first, on every request: it also takes the door's header off
  const throughDoor = throughAdminDoor(req)
  // the preflight of a browser: it carries no body and checks nothing
  if (req.method === "OPTIONS") return next()
  const { actor_type, auth_provider } = req.params
  const closed =
    (actor_type === "user" && adminScreenOff(process.env)) ||
    // `/auth/<provider>/user` is Medusa's own way of making an admin out of a sign-in; the shop does not use it
    // compared as the router does: in any letter case
    ([actor_type, auth_provider].some((part) => part.toLowerCase() === "user") && !throughDoor) ||
    (auth_provider === PASSWORD_PROVIDER &&
      (!PASSWORD_ACTORS.includes(actor_type) ||
        req.method !== "POST" ||
        !PASSWORD_PATHS.includes(req.path.toLowerCase().replace(/\/+$/, ""))))
  if (closed) {
    res.status(404).json({ type: "not_found", message: "Not found" })
    return
  }
  next()
}

const atDoorOf =
  (actors: string[]) =>
  (guard: Guard): Guard =>
  (req, res, next) =>
    req.params.auth_provider === PASSWORD_PROVIDER && actors.includes(req.params.actor_type) ? guard(req, res, next) : next()

export const atCustomerDoor = atDoorOf(["customer"])
export const atAdminDoor = atDoorOf(["user"])
export const atEitherDoor = atDoorOf(PASSWORD_ACTORS)

/** Whose the password identity of an address is: an admin's (`user_id`), a customer's (`customer_id`), both or neither. */
type Owner = { user_id?: unknown; customer_id?: unknown }

/**
 * A DOOR ANSWERS FOR ITS OWN KIND OF ACCOUNT ONLY. For an address that is not this door's, the typed password is replaced by a random one
 * before the stock route: it then does the same hashing and gives the same answer as for any wrong password, byte for byte. It runs
 * after the attempt limit, so the try is counted like any other. An address that is both signs in at both doors.
 */
const hidePasswordOf =
  (notOurs: (owner: Owner) => boolean) =>
  async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const body = req.body as { email?: unknown; password?: unknown } | undefined
    if (typeof body?.email !== "string" || typeof body.password !== "string" || !body.password) return next()
    const [identity] = await req.scope
      .resolve(Modules.AUTH)
      .listProviderIdentities({ provider: PASSWORD_PROVIDER, entity_id: body.email }, { relations: ["auth_identity"] })
    const owner = (identity as { auth_identity?: { app_metadata?: Owner | null } } | undefined)?.auth_identity?.app_metadata
    if (owner && notOurs(owner)) body.password = randomBytes(32).toString("base64url")
    next()
  }

/** At the customer's door: an address that is an admin's and no customer's. */
export const hideAdminPassword = hidePasswordOf((owner) => !!owner.user_id && !owner.customer_id)
/** At the admin's door: an address that is a customer's and no admin's. */
export const hideCustomerPassword = hidePasswordOf((owner) => !!owner.customer_id && !owner.user_id)

/**
 * ONE ADDRESS, ONE SPELLING. The stock password provider keeps an address as it was typed, the customer record in lower case, so `Nev@x.hu` and
 * `nev@x.hu` are two passwords for one mailbox, and a password under one spelling is not found from the other. Every new password identity is
 * therefore made in lower case, and a sign-in or a reset asks for the lower-case one. AN IDENTITY MADE BEFORE THIS under another spelling still
 * works as it is typed: it is looked for first (one read, only when the address has a capital letter).
 */
export const oneSpellingOfAddress =
  (field: "email" | "identifier", { signUp = false }: { signUp?: boolean } = {}): Guard =>
  async (req, _res, next) => {
    const body = req.body as Record<string, unknown> | undefined
    const typed = body?.[field]
    if (typeof typed !== "string") return next()
    const one = typed.trim().toLowerCase()
    if (one === typed) return next()
    if (!signUp) {
      const [asTyped] = await req.scope
        .resolve(Modules.AUTH)
        .listProviderIdentities({ provider: PASSWORD_PROVIDER, entity_id: typed }, { select: ["id"] })
      if (asTyped) return next()
    }
    body![field] = one
    next()
  }

/**
 * MEDUSA'S OWN ADDRESS VERIFICATION IS CLOSED: it would have the shop mail a code to any address on request, and the shop confirms an address in
 * its own way (known-address.ts). Mounted without a method, every sub-path below it.
 */
export const closeVerificationDoors = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  if (req.method === "OPTIONS") return next()
  res.status(404).json({ type: "not_found", message: "Not found" })
}
