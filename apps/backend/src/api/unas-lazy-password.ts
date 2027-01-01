import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { lazyPasswordDeps } from "../workflows/utils/unas-lazy-password/deps"
import {
  accountWithoutPassword,
  importedSignUpRefusal,
  type LazyPasswordDeps,
  lazySignIn,
  preparePasswordReset,
  signUpRefused,
  unasLazyPasswordOn,
} from "../workflows/utils/unas-lazy-password/lazy-password"

/**
 * THE THREE DOORS OF AN IMPORTED UNAS CUSTOMER (V1 K6, slice 2; the rules in workflows/utils/unas-lazy-password/lazy-password.ts):
 *   sign-in           after `signInAttempts`: the lazy transfer, then the stock sign-in (the address lower-cased for such a customer)
 *   sign-up           refused with a sentence for an imported customer's address, and for an account that has no password
 *   forgotten password  a placeholder identity first, so the stock route has something to mail for
 * None of them answers for the stock route otherwise, and a failure of their own never stops the stock route: it answers as it would.
 * Nothing of the request is logged; a failure logs its kind only.
 */
type Body = Record<string, unknown> | undefined

const warn = (req: MedusaRequest, what: string) => {
  try {
    req.scope.resolve(ContainerRegistrationKeys.LOGGER).warn(`UNAS lazy password: ${what}`)
  } catch {
    // no logger: nothing to do
  }
}

export const unasLazySignInFor =
  (depsOf: (req: MedusaRequest) => LazyPasswordDeps, env: NodeJS.ProcessEnv = process.env) =>
  async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const body = req.body as Body
    if (typeof body?.email !== "string" || typeof body?.password !== "string" || !body.password) return next()
    try {
      const { email, outcome } = await lazySignIn(depsOf(req), { email: body.email, password: body.password }, unasLazyPasswordOn(env))
      if (email !== body.email) body.email = email
      if (outcome === "unavailable") warn(req, "the OS check did not answer")
    } catch (error) {
      warn(req, `the transfer failed (${error instanceof Error ? error.name : "unknown"})`)
    }
    next()
  }

export const unasImportedSignUpFor =
  (depsOf: (req: MedusaRequest) => LazyPasswordDeps, env: NodeJS.ProcessEnv = process.env) =>
  async (req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) => {
    const body = req.body as Body
    if (typeof body?.email !== "string") return next()
    try {
      if (await signUpRefused(depsOf(req), body.email)) {
        res.status(409).json({ type: "conflict", message: importedSignUpRefusal(env) })
        return
      }
      if (await accountWithoutPassword(depsOf(req), body.email)) {
        // the storefront knows it by "email already exists" (auth-hiba.ts)
        res.status(409).json({ type: "conflict", message: "An account with this email already exists" })
        return
      }
    } catch (error) {
      // the check could not answer: the sign-up waits (503) rather than going on unchecked (barracuda on #1096)
      warn(req, `the sign-up check failed (${error instanceof Error ? error.name : "unknown"})`)
      res.status(503).json({ type: "unavailable", message: "A regisztráció most nem lehetséges, próbáld újra pár perc múlva." })
      return
    }
    next()
  }

export const unasImportedResetFor =
  (depsOf: (req: MedusaRequest) => LazyPasswordDeps) =>
  async (req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) => {
    const body = req.body as Body
    if (typeof body?.identifier !== "string") return next()
    try {
      await preparePasswordReset(depsOf(req), body.identifier)
    } catch (error) {
      warn(req, `the reset placeholder failed (${error instanceof Error ? error.name : "unknown"})`)
    }
    next()
  }

const depsOf = (req: MedusaRequest) => lazyPasswordDeps(req.scope)
export const unasLazySignIn = unasLazySignInFor(depsOf)
export const unasImportedSignUp = unasImportedSignUpFor(depsOf)
export const unasImportedReset = unasImportedResetFor(depsOf)
