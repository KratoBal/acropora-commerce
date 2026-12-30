import { getAuthContextFromJwtToken } from "@medusajs/framework/http"
import type { AuthContext, MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

/**
 * A SIGN-IN LASTS AS LONG AS WHAT IT WAS MADE WITH (task munkamenet-ervenyesseg). This runs before every customer, admin and `/auth`
 * route and takes a sign-in off the request when
 *
 *   its identity is gone                                    (the account was deleted, or the way of signing in was removed)
 *   the identity no longer belongs to the signed-in person  (the admin was removed, the customer unlinked)
 *   the password changed after it was made                  (`getCredentialsUpdatedAt`, the date Medusa itself uses)
 *   the session is older than the token it was made from    (a session's own cookie is renewed by every request)
 *
 * OFF THE REQUEST, NOT A REFUSAL, on the store's routes: a route that needs a customer then answers 401 by itself, and one that does
 * not (the cart, the products) goes on as for a visitor. On an admin route the namespace's authentication has already let it through,
 * so that one is answered here.
 *
 * WHAT IT DOES NOT TOUCH: the secret API key (Basic), and a token that names no identity (the password reset's own link token).
 * A read that fails is an error, never a pass.
 */
type Provider = { provider?: string | null; provider_metadata?: Record<string, unknown> | null }
type Identity = { app_metadata?: Record<string, unknown> | null; provider_identities?: Provider[] | null }
type SignIn = Partial<AuthContext> & { auth_provider?: string; iat?: number; exp?: number }
type Request = MedusaRequest & { auth_context?: SignIn; session?: { auth_context?: SignIn } }

const seconds = (date: Date | string) => Math.floor(new Date(date).getTime() / 1000)

/** Whether this sign-in may still be used. One read of the identity, and none for a request without a sign-in. */
export const signInStands = async (scope: MedusaRequest["scope"], signIn: SignIn, now: number = Date.now()): Promise<boolean> => {
  if (!signIn.auth_identity_id) return true
  if (typeof signIn.exp === "number" && signIn.exp * 1000 <= now) return false
  const auth = scope.resolve(Modules.AUTH) as unknown as {
    listAuthIdentities: (filter: { id: string }, config: { take: number; relations: string[] }) => Promise<Identity[]>
    getCredentialsUpdatedAt: (provider: string, identity: Provider) => Promise<Date | string | null | undefined>
  }
  const [identity] = await auth.listAuthIdentities({ id: signIn.auth_identity_id }, { take: 1, relations: ["provider_identities"] })
  const ways = (identity?.provider_identities ?? []).filter(
    ({ provider }) => !!provider && (!signIn.auth_provider || provider === signIn.auth_provider)
  )
  if (!ways.length) return false
  if (signIn.actor_id && identity!.app_metadata?.[`${signIn.actor_type}_id`] !== signIn.actor_id) return false
  for (const way of ways) {
    const changed = await auth.getCredentialsUpdatedAt(way.provider!, way)
    if (changed && !(typeof signIn.iat === "number" && signIn.iat >= seconds(changed))) return false
  }
  return true
}

const bearerOf = (req: Request): SignIn | null => {
  const { http } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig
  return getAuthContextFromJwtToken(
    req.headers.authorization,
    http.jwtSecret as string,
    ["bearer"],
    ["*"],
    http.jwtPublicKey,
    http.jwtVerifyOptions ?? http.jwtOptions
  ) as SignIn | null
}

export const refuseStaleSignIn = async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
  const request = req as Request
  // the same sign-in is met twice on a request (its token or session, and what the namespace read from it): judged once, by its claims
  const judged = new Map<string, Promise<boolean>>()
  const stands = (signIn: SignIn) => {
    const { auth_identity_id, auth_provider, actor_type, actor_id, iat, exp } = signIn
    const key = JSON.stringify([auth_identity_id, auth_provider, actor_type, actor_id, iat, exp])
    if (!judged.has(key)) judged.set(key, signInStands(req.scope, signIn))
    return judged.get(key)!
  }

  const session = request.session?.auth_context
  if (session && !(await stands(session))) delete request.session!.auth_context
  const bearer = bearerOf(request)
  if (bearer && !(await stands(bearer))) delete req.headers.authorization

  // the namespace's own authentication ran before this one: what it read is judged for itself, wherever it came from
  if (!request.auth_context || (await stands(request.auth_context))) return next()
  delete request.auth_context
  if (req.baseUrl.toLowerCase().startsWith("/admin")) {
    res.status(401).json({ message: "Unauthorized" })
    return
  }
  next()
}
