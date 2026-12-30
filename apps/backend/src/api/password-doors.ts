import { randomBytes } from "node:crypto"

import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { Modules } from "@medusajs/framework/utils"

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

/** `DISABLE_MEDUSA_ADMIN` closes the admin screen (medusa-config.ts), and with it every admin door under `/auth`. */
const adminScreenOff = (env: NodeJS.ProcessEnv) => env.DISABLE_MEDUSA_ADMIN === "true"

/** Mounted without a method, so it sees every method and every sub-path of `/auth/:actor_type/:auth_provider`. */
export const closePasswordDoors = (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  // the preflight of a browser: it carries no body and checks nothing
  if (req.method === "OPTIONS") return next()
  const { actor_type, auth_provider } = req.params
  const closed =
    (actor_type === "user" && adminScreenOff(process.env)) ||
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

/**
 * THE CUSTOMER'S DOOR DOES NOT SAY WHETHER AN ADMIN'S PASSWORD IS RIGHT. For an address whose password identity belongs to an admin
 * and to no customer, the typed password is replaced by a random one before the stock route: it then does the same hashing and gives
 * the same answer as for any wrong password, byte for byte. It runs after the attempt limit, so the try is counted like any other.
 */
export const hideAdminPassword = async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
  const body = req.body as { email?: unknown; password?: unknown } | undefined
  if (typeof body?.email !== "string" || typeof body.password !== "string" || !body.password) return next()
  const [identity] = await req.scope
    .resolve(Modules.AUTH)
    .listProviderIdentities({ provider: PASSWORD_PROVIDER, entity_id: body.email }, { relations: ["auth_identity"] })
  const owner = (identity as { auth_identity?: { app_metadata?: Record<string, unknown> | null } } | undefined)?.auth_identity
    ?.app_metadata
  if (owner?.user_id && !owner.customer_id) body.password = randomBytes(32).toString("base64url")
  next()
}
