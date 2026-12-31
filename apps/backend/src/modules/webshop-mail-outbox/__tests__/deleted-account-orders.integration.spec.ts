import { dirname, join } from "node:path"

import type { IAuthModuleService, ICustomerModuleService, IOrderModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { initModules, moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { LOYALTY_MODULE } from "../../loyalty"
import { NEWSLETTER_MODULE } from "../../newsletter"
import { deleteCustomerAccount } from "../../../workflows/utils/account-deletion/delete-account"
import { OWNERLESS_AFTER_MS, accountDeletionDeps } from "../../../workflows/utils/account-deletion/deps"

jest.setTimeout(180_000)

// Medusa's own modules are not dependencies of the shop: they are found from `@medusajs/medusa`, which brings them
const MEDUSA = dirname(require.resolve("@medusajs/medusa/package.json"))
const moduleRoot = (name: string) => join(dirname(require.resolve(name, { paths: [MEDUSA] })), "..")
const CUSTOMER = moduleRoot("@medusajs/customer")
const AUTH = moduleRoot("@medusajs/auth")
const ORDER = moduleRoot("@medusajs/order")

/*
  THE DELETED ACCOUNT, ITS ORDERS AND ITS SIGN-INS (card 73bc282f), on a real Postgres with Medusa's own customer, auth and order modules.

  WHAT TURNS IT RED: any order table's row changed by a letter; an admin who was a customer too not signing in afterwards; the customer's own
  sign-in left; a half-made sign-in keeping the address (its owner could not sign up again), or a sign-up under way taken away; a row that was
  soft-deleted for another reason keeping a name, an address or a metadata key; a live account losing its newsletter, its sign-in or anything of
  its row because an old row with the same address was emptied, or being told that it was deleted.
*/
moduleIntegrationTestRunner<ICustomerModuleService>({
  moduleName: Modules.CUSTOMER,
  resolve: CUSTOMER,
  pathToMigrations: [CUSTOMER, AUTH, ORDER].map((root) => join(root, "dist", "migrations")),
  testSuite: ({ MikroOrmWrapper, service, dbConfig }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const PASSWORD = "egy-hosszu-jelszo"
    let auth: IAuthModuleService
    let orders: IOrderModuleService
    let shutdown: (() => Promise<void>) | undefined
    /** the addresses the newsletter was asked to let go */
    let left: string[]

    beforeEach(async () => {
      left = []
      const app = await initModules({
        databaseConfig: dbConfig,
        modulesConfig: {
          [Modules.AUTH]: {
            resolve: AUTH,
            options: { providers: [{ resolve: moduleRoot("@medusajs/auth-emailpass"), id: "emailpass" }] },
          },
          [Modules.ORDER]: { resolve: ORDER },
        } as never,
      })
      shutdown = app.shutdown
      auth = (app.medusaApp.modules as Record<string, unknown>)[Modules.AUTH] as IAuthModuleService
      orders = (app.medusaApp.modules as Record<string, unknown>)[Modules.ORDER] as IOrderModuleService
      for (const sql of [
        `create table if not exists webshop_mail_outbox (id text, template text, facts jsonb, "to" text, resource_id text, sent_at timestamptz,
           discarded_at timestamptz, discarded_by text, next_attempt_at timestamptz, claimed_until timestamptz, updated_at timestamptz, deleted_at timestamptz)`,
        `create table if not exists notification (id text, "to" text, data jsonb, provider_data jsonb, resource_id text, updated_at timestamptz, deleted_at timestamptz)`,
        `create table if not exists test_mail (id text, resource_id text, deleted_at timestamptz)`,
      ])
        await knex().raw(sql)
    })
    afterEach(() => shutdown?.())

    const depsOf = () => {
      const services: Record<string, unknown> = {
        [Modules.CUSTOMER]: service,
        [Modules.AUTH]: auth,
        [LOYALTY_MODULE]: { balanceOf: async () => 0 },
        [NEWSLETTER_MODULE]: { unsubscribeByEmail: async (email: string) => (left.push(email), true) },
        [ContainerRegistrationKeys.PG_CONNECTION]: knex(),
        [ContainerRegistrationKeys.LOGGER]: { info: () => {}, warn: () => {} },
      }
      const scope = { resolve: (name: string) => services[name] } as unknown as MedusaContainer
      return { ...accountDeletionDeps(scope), notifyOs: async () => "skipped" as const }
    }
    const signUp = async (email: string, app_metadata: Record<string, unknown>) => {
      const made = await auth.register("emailpass", { body: { email, password: PASSWORD } } as never)
      expect(made.success).toBe(true)
      await auth.updateAuthIdentities({ id: made.authIdentity!.id, app_metadata })
      return made.authIdentity!.id
    }
    const signsIn = async (email: string) =>
      (await auth.authenticate("emailpass", { body: { email, password: PASSWORD } } as never)).success

    /** every row of every order table, as text */
    const orderRows = async () => {
      const tables = (
        await knex().raw(`select table_name from information_schema.tables where table_schema = 'public' and table_name like 'order%' order by 1`)
      ).rows as { table_name: string }[]
      const rows: string[] = []
      for (const { table_name } of tables)
        for (const { line } of (await knex().raw(`select row_to_json(t)::text as line from "${table_name}" t order by 1`)).rows)
          rows.push(`${table_name} ${line}`)
      return rows
    }

    it("the order stays to the letter, with its own name and address", async () => {
      const customer = await service.createCustomers({
        email: "anna@example.hu",
        first_name: "Anna",
        has_account: true,
        addresses: [{ first_name: "Anna", city: "Budapest" }],
        metadata: { unas_customer_id: "1" },
      })
      const address = { first_name: "Anna", last_name: "Kiss", address_1: "Fő utca 1.", city: "Budapest", postal_code: "1011", country_code: "hu" }
      await orders.createOrders({
        currency_code: "huf",
        email: "anna@example.hu",
        customer_id: customer.id,
        shipping_address: address,
        billing_address: address,
        items: [{ title: "Akvárium só", quantity: 2, unit_price: 12990 }],
        metadata: { storefront_locale: "hu" },
      } as never)
      const before = await orderRows()
      expect(before.some((line) => line.includes("anna@example.hu"))).toBe(true)
      expect(before.some((line) => line.includes("Fő utca 1."))).toBe(true)

      await deleteCustomerAccount(customer.id, depsOf())

      expect(await orderRows()).toEqual(before)
      const [row] = (await knex().raw(`select email, first_name from customer where id = ?`, [customer.id])).rows
      expect(row).toEqual({ email: `torolt-${customer.id}@torolt.invalid`, first_name: null })
    })

    it("an admin who was a customer too still signs in; the customer's own sign-in is gone", async () => {
      const [both, own] = await service.createCustomers([
        { email: "admin@example.hu", has_account: true },
        { email: "anna@example.hu", has_account: true },
      ])
      const shared = await signUp("admin@example.hu", { user_id: "user_9", customer_id: both!.id })
      await signUp("anna@example.hu", { customer_id: own!.id })

      await deleteCustomerAccount(both!.id, depsOf())
      await deleteCustomerAccount(own!.id, depsOf())

      expect(await signsIn("admin@example.hu")).toBe(true)
      expect((await auth.retrieveAuthIdentity(shared)).app_metadata).toMatchObject({ user_id: "user_9", customer_id: null })
      expect(await signsIn("anna@example.hu")).toBe(false)
    })

    it("a half-made sign-in under the address goes, a fresh one and an admin's stay", async () => {
      const [old, fresh, admin] = await service.createCustomers([
        { email: "regi@example.hu", has_account: true },
        { email: "friss@example.hu", has_account: true },
        { email: "admin@example.hu", has_account: true },
      ])
      const half = await signUp("Regi@example.hu", {})
      await signUp("friss@example.hu", {})
      const user = await signUp("admin@example.hu", { user_id: "user_9" })
      await knex().raw(`update auth_identity set created_at = ? where id in (?, ?)`, [new Date(Date.now() - OWNERLESS_AFTER_MS - 1000), half, user])

      for (const customer of [old, fresh, admin]) await deleteCustomerAccount(customer!.id, depsOf())

      expect(await signsIn("Regi@example.hu")).toBe(false)
      expect(await signsIn("friss@example.hu")).toBe(true)
      expect(await signsIn("admin@example.hu")).toBe(true)
      // the address is free for its owner
      await signUp("Regi@example.hu", {})
    })

    it("an old row whose address a live account has is emptied alone", async () => {
      const old = await service.createCustomers({ email: "anna@example.hu", first_name: "Régi", has_account: true, metadata: { unas_customer_id: "1" } })
      await service.softDeleteCustomers([old.id])
      const live = await service.createCustomers({
        email: "Anna@example.hu",
        first_name: "Anna",
        has_account: true,
        addresses: [{ first_name: "Anna", city: "Budapest" }],
        metadata: { unas_customer_id: "1" },
      })
      const half = await signUp("anna@example.hu", {})
      await knex().raw(`update auth_identity set created_at = ? where id = ?`, [new Date(Date.now() - OWNERLESS_AFTER_MS - 1000), half])
      const rowOf = async (id: string) => (await knex().raw(`select row_to_json(c)::text as line from customer c where id = ?`, [id])).rows[0].line
      const before = await rowOf(live.id)

      const result = await deleteCustomerAccount(old.id, depsOf())

      // no address in the result: no mail can go
      expect(result).toMatchObject({ liveAccount: true, repeated: false, email: null, newsletterLeft: false, authIdentitiesDeleted: 0 })
      expect(left).toEqual([])
      expect(await rowOf(old.id)).not.toMatch(/Régi|anna@/i)
      expect(await rowOf(live.id)).toBe(before)
      expect((await knex().raw(`select count(*)::int as n from customer_address where customer_id = ?`, [live.id])).rows[0].n).toBe(1)
      expect(await signsIn("anna@example.hu")).toBe(true)
    })

    it("a row soft-deleted for another reason loses its name, its addresses and its metadata", async () => {
      const customer = await service.createCustomers({
        email: "anna@example.hu",
        first_name: "Anna",
        last_name: "Kiss",
        phone: "+36 30 000 0000",
        company_name: "Kiss Bt.",
        has_account: true,
        addresses: [{ first_name: "Anna", city: "Budapest" }],
        metadata: { unas_customer_id: "1" },
      })
      await service.softDeleteCustomers([customer.id])

      const result = await deleteCustomerAccount(customer.id, depsOf())

      expect(result).toMatchObject({ repeated: false, email: "anna@example.hu" })
      const [row] = (
        await knex().raw(`select email, first_name, last_name, phone, company_name, metadata, deleted_at is not null as gone from customer where id = ?`, [
          customer.id,
        ])
      ).rows
      expect(row).toEqual({
        email: `torolt-${customer.id}@torolt.invalid`,
        first_name: null,
        last_name: null,
        phone: null,
        company_name: null,
        metadata: { account_deleted_at: expect.any(String), os_notified: false },
        gone: true,
      })
      expect((await knex().raw(`select count(*)::int as n from customer_address where customer_id = ?`, [customer.id])).rows[0].n).toBe(0)
      expect(await deleteCustomerAccount(customer.id, depsOf())).toMatchObject({ repeated: true, email: null })
    })
  },
})
