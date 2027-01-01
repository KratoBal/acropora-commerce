import { dirname, join } from "node:path"

import type { IAuthModuleService, ICustomerModuleService, MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { initModules, moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { signInStands } from "../../../api/refuse-stale-sign-in"
import { lazyPasswordDeps } from "../../../workflows/utils/unas-lazy-password/deps"
import { accountWithoutPassword, lazySignIn, preparePasswordReset } from "../../../workflows/utils/unas-lazy-password/lazy-password"

jest.setTimeout(180_000)

// Medusa's own modules are not dependencies of the shop: they are found from `@medusajs/medusa`, which brings them
const MEDUSA = dirname(require.resolve("@medusajs/medusa/package.json"))
const moduleRoot = (name: string) => join(dirname(require.resolve(name, { paths: [MEDUSA] })), "..")
const CUSTOMER = moduleRoot("@medusajs/customer")
const AUTH = moduleRoot("@medusajs/auth")

/*
  THE FORGOTTEN PASSWORD OF AN IMPORTED CUSTOMER AND OF AN ACCOUNT WITHOUT A PASSWORD, on a real Postgres with Medusa's own customer and auth modules.

  WHAT TURNS IT RED: a customer deleted on Medusa's admin page and loaded again who sets a new password and still does not get in; a password set
  before that opens the account; anything of the old identity carried over; a request alone opens the account; two requests that leave two
  identities or none; an identity tied to anybody but the imported account of the very same address, or taken
  from an admin or from a living customer; an account made with Google that cannot get a password, or gets one before its address is confirmed.
*/
moduleIntegrationTestRunner<ICustomerModuleService>({
  moduleName: Modules.CUSTOMER,
  resolve: CUSTOMER,
  pathToMigrations: [CUSTOMER, AUTH].map((root) => join(root, "dist", "migrations")),
  testSuite: ({ MikroOrmWrapper, service, dbConfig }) => {
    const EMAIL = "anna@example.test"
    const [BEFORE, CHOSEN] = ["a-korabbi-jelszo-1", "az-uj-sajat-jelszo-2"]
    let auth: IAuthModuleService
    let shutdown: (() => Promise<void>) | undefined

    beforeEach(async () => {
      const app = await initModules({
        databaseConfig: dbConfig,
        modulesConfig: {
          [Modules.AUTH]: {
            resolve: AUTH,
            options: { providers: [{ resolve: moduleRoot("@medusajs/auth-emailpass"), id: "emailpass" }] },
          },
        } as never,
      })
      shutdown = app.shutdown
      auth = (app.medusaApp.modules as Record<string, unknown>)[Modules.AUTH] as IAuthModuleService
    })
    afterEach(() => shutdown?.())

    const deps = () =>
      lazyPasswordDeps({ resolve: (name: string) => (name === Modules.AUTH ? auth : service) } as unknown as MedusaContainer, {})
    const load = (email = EMAIL, more: Record<string, unknown> = {}) =>
      service.createCustomers({ email, has_account: true, metadata: { unas_customer_id: "1" }, ...more } as never) as unknown as Promise<{ id: string }>
    /** Whose sign-in this password opens: the customer's id, `null` for nobody's, `false` when it opens nothing. */
    const opens = async (password: string, email = EMAIL) => {
      const answer = await auth.authenticate("emailpass", { body: { email, password } } as never)
      return answer.success ? ((answer.authIdentity!.app_metadata?.customer_id as string | null | undefined) ?? null) : false
    }
    /** What the mailed link does on the stock route, after the route checked the link's token. */
    const useLink = (password: string, email = EMAIL) => auth.updateProvider("emailpass", { entity_id: email, password } as never)
    const signUp = async (app_metadata: Record<string, unknown>, email = EMAIL) => {
      const made = await auth.register("emailpass", { body: { email, password: BEFORE } } as never)
      await auth.updateAuthIdentities({ id: made.authIdentity!.id, app_metadata })
    }
    const stored = async () =>
      (
        await (MikroOrmWrapper.getManager() as any)
          .getKnex()
          .raw(`select p.entity_id, p.provider_metadata, a.app_metadata from provider_identity p join auth_identity a on a.id = p.auth_identity_id order by 1`)
      ).rows
    /** Medusa's own admin page: the customer is deleted, the identity is kept for its other entry and only untied. */
    const deleteOnMedusasPage = async (id: string) => {
      await service.softDeleteCustomers([id])
      for (const identity of await auth.listAuthIdentities({}))
        if (identity.app_metadata?.customer_id === id) await auth.updateAuthIdentities({ id: identity.id, app_metadata: { customer_id: null } })
    }

    it("loaded for the first time: the link's password opens the account, nothing does before it", async () => {
      const { id } = await load()
      expect(await preparePasswordReset(deps(), EMAIL)).toBe("placeholder_made")
      expect(await opens(CHOSEN)).toBe(false)
      await useLink(CHOSEN)
      expect(await opens(CHOSEN)).toBe(id)
    })

    it("deleted and loaded again: the same, and the password from before opens nothing from the request on", async () => {
      const first = await load()
      await preparePasswordReset(deps(), EMAIL)
      await useLink(BEFORE)
      expect(await opens(BEFORE)).toBe(first.id)
      await deleteOnMedusasPage(first.id)
      expect(await opens(BEFORE)).toBeNull()

      const again = await load()
      expect(await preparePasswordReset(deps(), "Anna@Example.test")).toBe("placeholder_made")
      expect(await opens(BEFORE)).toBe(false)
      expect(await preparePasswordReset(deps(), EMAIL)).toBe("has_identity")
      expect(await stored()).toHaveLength(1)
      await useLink(CHOSEN)
      expect(await opens(CHOSEN)).toBe(again.id)
      expect(await opens(BEFORE)).toBe(false)
    })

    it("nothing of the untied identity is carried over", async () => {
      await signUp({ customer_id: null })
      const [old] = await auth.listAuthIdentities({})
      const scope = { resolve: () => auth } as unknown as MedusaContainer
      // the newest a sign-in can be: `iat` is a whole second, and this one is not older than the request itself
      const signIn = { auth_identity_id: old!.id, auth_provider: "emailpass", actor_type: "customer", actor_id: "", iat: Math.floor(Date.now() / 1000) + 60 }
      expect(await signInStands(scope, signIn)).toBe(true)
      const { id } = await load()
      await preparePasswordReset(deps(), EMAIL)
      expect(await signInStands(scope, signIn)).toBe(false)
      const now = await auth.listAuthIdentities({})
      expect(now.map((one) => [one.id === old!.id, one.app_metadata?.customer_id])).toEqual([[false, id]])
    })

    it.each([false, true])("two requests at once leave one identity, the customer's (an untied one before: %s)", async (untied) => {
      const { id } = await load()
      if (untied) await signUp({ customer_id: null })
      // the one that comes second may fail: the stock route answers after either
      const answers = await Promise.allSettled([preparePasswordReset(deps(), EMAIL), preparePasswordReset(deps(), EMAIL)])
      expect(answers.some(({ status }) => status === "fulfilled")).toBe(true)
      expect((await auth.listAuthIdentities({})).map((one) => one.app_metadata?.customer_id)).toEqual([id])
      expect(await stored()).toHaveLength(1)
      await useLink(CHOSEN)
      expect(await opens(CHOSEN)).toBe(id)
    })

    it("a second deletion and loading ends the same way", async () => {
      for (const password of [BEFORE, CHOSEN]) {
        const { id } = await load()
        await preparePasswordReset(deps(), EMAIL)
        await useLink(password)
        expect(await opens(password)).toBe(id)
        await deleteOnMedusasPage(id)
      }
    })

    it.each([
      ["the address has a guest's record only", { has_account: false }, EMAIL],
      ["the account was not imported", { metadata: {} }, EMAIL],
      ["the customer is blocked", { metadata: { unas_customer_id: "1", unas_blocked: true } }, EMAIL],
      ["the imported account has another address", {}, "anna.k@example.test"],
    ])("nothing is tied or changed when %s", async (_why, more, email) => {
      await load(email, more)
      await signUp({ customer_id: null })
      const before = await stored()
      await preparePasswordReset(deps(), EMAIL)
      expect(await stored()).toEqual(before)
    })

    it("an admin's sign-in and a living customer's stay theirs", async () => {
      const other = await load("masik@example.test")
      await load()
      for (const owner of [{ user_id: "user_1", customer_id: null }, { customer_id: other.id, user_id: null }]) {
        const [identity] = await auth.listAuthIdentities({})
        if (identity) await auth.updateAuthIdentities({ id: identity.id, app_metadata: owner })
        else await signUp(owner)
        const before = await stored()
        expect(await preparePasswordReset(deps(), EMAIL)).toBe("has_identity")
        expect(await stored()).toEqual(before)
        expect(await opens(BEFORE)).toBe(owner.customer_id)
      }
    })

    describe("an account made with Google", () => {
      const google = async (metadata: Record<string, unknown>) => {
        const { id } = await load(EMAIL, { metadata })
        await auth.createAuthIdentities({ provider_identities: [{ provider: "google", entity_id: "g-1" }], app_metadata: { customer_id: id } } as never)
        return id
      }
      const CONFIRMED = { acropora_verified_email: EMAIL }

      it("gets a password from the letter", async () => {
        const id = await google(CONFIRMED)
        expect(await accountWithoutPassword(deps(), EMAIL)).toBe(true)
        expect(await preparePasswordReset(deps(), EMAIL)).toBe("placeholder_made")
        await useLink(CHOSEN)
        expect(await opens(CHOSEN)).toBe(id)
        expect(await accountWithoutPassword(deps(), EMAIL)).toBe(false)
      })

      it("only the password set from the letter opens it", async () => {
        const id = await google(CONFIRMED)
        await auth.register("emailpass", { body: { email: EMAIL, password: BEFORE } } as never)
        expect(await preparePasswordReset(deps(), EMAIL)).toBe("placeholder_made")
        expect(await opens(BEFORE)).toBe(false)
        await useLink(CHOSEN)
        expect(await opens(CHOSEN)).toBe(id)
      })

      it.each([{}, { acropora_verified_email: "masik@example.test" }])("not while its address is not confirmed; a sign-up with it is refused all the same (%j)", async (metadata) => {
        await google(metadata)
        const before = await stored()
        expect(await accountWithoutPassword(deps(), EMAIL)).toBe(true)
        expect(await preparePasswordReset(deps(), EMAIL)).toBe("not_known")
        expect(await stored()).toEqual(before)
      })
    })

    it("the old shop's right password ties it too, a wrong one changes nothing", async () => {
      await signUp({ customer_id: null })
      const { id } = await load()
      const answering = (valid: boolean) => ({ ...deps(), checkUnas: async () => valid })
      const before = await stored()
      expect((await lazySignIn(answering(false), { email: EMAIL, password: BEFORE }, true)).outcome).toBe("invalid")
      expect(await stored()).toEqual(before)
      expect((await lazySignIn(answering(true), { email: EMAIL, password: CHOSEN }, true)).outcome).toBe("transferred")
      expect(await opens(CHOSEN)).toBe(id)
      expect(await opens(BEFORE)).toBe(false)
    })
  },
})
