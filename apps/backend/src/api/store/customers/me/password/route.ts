import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules, generateJwtToken } from "@medusajs/framework/utils"

import { TOO_MANY_ATTEMPTS, passwordChangeAttempts } from "../../../../attempt-limits"
import { notifyPasswordChanged } from "../../../../../workflows/utils/webshop-mail/account-mails"
import { StoreChangePasswordType } from "./validators"

const PROVIDER = "emailpass"

/**
 * POST /store/customers/me/password
 *
 * Changes the signed-in customer's password. Medusa's own
 * `/auth/customer/emailpass/update` accepts only a single-use reset token,
 * which leaves only through the `auth.password_reset` event; we send no email,
 * so the store cannot obtain one. Here the current password stands in for
 * that token: it is checked first, then the same provider update runs.
 *
 * The session comes from Medusa's `/store/customers/me*` middleware. The
 * provider identity is looked up from the session's auth identity, not from a
 * submitted email, so a customer can only change their own password.
 *
 * The change ends every sign-in made before it, this one included
 * (refuse-stale-sign-in.ts), so the answer carries a fresh `token` for the
 * customer who has just proven the password. The attempts are limited
 * (attempt-limits.ts) and the new password needs ten characters
 * (password-rules.ts).
 */
export const POST = async (
  req: MedusaStoreRequest<StoreChangePasswordType>,
  res: MedusaResponse,
) => {
  const authIdentityId = req.auth_context?.auth_identity_id
  if (!authIdentityId) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Unauthorized")
  }

  // Five tries per account in fifteen minutes: this route answers whether the
  // current password is right, so it is a password-guessing door (audit P1/8).
  if (!(await passwordChangeAttempts.allow(authIdentityId))) {
    res.status(429).json(TOO_MANY_ATTEMPTS)
    return
  }

  const { current_password, new_password, locale } = req.validatedBody
  const auth = req.scope.resolve(Modules.AUTH)

  const [identity] = await auth.listProviderIdentities({
    auth_identity_id: authIdentityId,
    provider: PROVIDER,
  })
  if (!identity) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This account has no password sign-in",
    )
  }

  // A wrong current password is 400, not 401: the session itself is fine, and
  // a 401 would read as an expired sign-in on the storefront.
  const check = await auth.authenticate(PROVIDER, {
    body: { email: identity.entity_id, password: current_password },
  })
  if (!check.success || check.authIdentity?.id !== authIdentityId) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Current password is incorrect",
    )
  }

  const update = await auth.updateProvider(PROVIDER, {
    entity_id: identity.entity_id,
    password: new_password,
  })
  if (!update.success) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Password could not be changed",
    )
  }

  // THE NOTICE (card cdb171a9): not awaited, never throws; the password already stands
  void notifyPasswordChanged(req.scope, { email: identity.entity_id, changed_at: Date.now(), language: locale }).catch(() => undefined)

  // the same sign-in, made now: the claims as they stood, only the dates are new
  const { iat: _iat, exp: _exp, ...claims } = req.auth_context as typeof req.auth_context & { iat?: number; exp?: number }
  const { http } = req.scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE).projectConfig
  const token = generateJwtToken(claims, {
    secret: http.jwtSecret,
    expiresIn: http.jwtExpiresIn,
    jwtOptions: http.jwtOptions,
  })
  res.json({ success: true, token })
}
