import { dirname, join } from "node:path"

import type { ICustomerModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { LOYALTY_MODULE } from "../../loyalty"
import { NEWSLETTER_MODULE } from "../../newsletter"
import { deleteCustomerAccount } from "../../../workflows/utils/account-deletion/delete-account"
import { accountDeletionDeps } from "../../../workflows/utils/account-deletion/deps"

jest.setTimeout(120_000)

// Medusa's own module is not a dependency of the shop: it is found from `@medusajs/medusa`, which brings it
const CUSTOMER_MODULE = join(
  dirname(require.resolve("@medusajs/customer", { paths: [dirname(require.resolve("@medusajs/medusa/package.json"))] })),
  ".."
)

/*
  NOTHING OF THE CUSTOMER STAYS IN THE DELETED ACCOUNT'S METADATA (card 4beec2a3), on a real Postgres with Medusa's own customer module and
  the real deletion. The module merges a written metadata into the stored one key by key, which no fake shows.

  WHAT TURNS IT RED: any earlier key left on the row (the old shop's ids and username, a consent record, a key nobody listed); the two marks
  the OS notice and the mail scrub look for missing; another customer's row touched.
*/
moduleIntegrationTestRunner<ICustomerModuleService>({
  moduleName: Modules.CUSTOMER,
  resolve: CUSTOMER_MODULE,
  pathToMigrations: join(CUSTOMER_MODULE, "dist", "migrations"),
  testSuite: ({ MikroOrmWrapper, service }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const KEPT = { unas_username: "bela", anything: 1 }

    it("the row keeps the two marks and nothing else, and the neighbour keeps everything", async () => {
      const [deleted, neighbour] = await service.createCustomers([
        {
          email: "anna@example.hu",
          first_name: "Anna",
          phone: "+36 30 000 0000",
          has_account: true,
          addresses: [{ first_name: "Anna", city: "Budapest" }],
          metadata: {
            unas_username: "anna",
            unas_customer_id: "123",
            mail_data_hash: "abc",
            storefront_locale: "en",
            aszf_elfogadas: { idopont: "2026-12-29T10:00:00.000Z", verzio: "v1" },
            a_key_nobody_listed: { nested: ["x"] },
          },
        },
        { email: "bela@example.hu", has_account: true, metadata: KEPT },
      ])
      await knex().raw(`create table if not exists auth_identity (id text, app_metadata jsonb, created_at timestamptz, deleted_at timestamptz)`)
      await knex().raw(`create table if not exists provider_identity (id text, auth_identity_id text, provider text, entity_id text, deleted_at timestamptz)`)
      await knex().raw(
        `create table if not exists webshop_mail_outbox (id text, template text, facts jsonb, "to" text, resource_id text, sent_at timestamptz,
           discarded_at timestamptz, discarded_by text, next_attempt_at timestamptz, claimed_until timestamptz, updated_at timestamptz, deleted_at timestamptz)`
      )
      await knex().raw(
        `create table if not exists notification (id text, "to" text, data jsonb, provider_data jsonb, resource_id text, updated_at timestamptz, deleted_at timestamptz)`
      )
      await knex().raw(`create table if not exists test_mail (id text, resource_id text, deleted_at timestamptz)`)
      const services: Record<string, unknown> = {
        [Modules.CUSTOMER]: service,
        [Modules.AUTH]: {},
        [LOYALTY_MODULE]: { balanceOf: async () => 0 },
        [NEWSLETTER_MODULE]: { unsubscribeByEmail: async () => false },
        [ContainerRegistrationKeys.PG_CONNECTION]: knex(),
        [ContainerRegistrationKeys.LOGGER]: { info: () => {}, warn: () => {} },
      }
      const scope = { resolve: (name: string) => services[name] } as unknown as MedusaContainer
      const now = new Date("2026-12-29T18:00:00.000Z")
      const deps = { ...accountDeletionDeps(scope), notifyOs: async () => "skipped" as const }

      await deleteCustomerAccount(deleted!.id, deps, now)

      const rows = (await knex().raw(`select id, email, first_name, phone, metadata, deleted_at is not null as gone from customer`)).rows
      expect(rows.find((row: any) => row.id === deleted!.id)).toEqual({
        id: deleted!.id,
        email: `torolt-${deleted!.id}@torolt.invalid`,
        first_name: null,
        phone: null,
        metadata: { account_deleted_at: now.toISOString(), os_notified: false },
        gone: true,
      })
      expect(rows.find((row: any) => row.id === neighbour!.id)).toMatchObject({ metadata: KEPT, gone: false })
      expect((await knex().raw(`select count(*)::int as n from customer_address where deleted_at is null`)).rows[0].n).toBe(0)

      // the OS has the notice later: its mark joins the two, and nothing comes back
      await deps.markOsNotified(deleted!.id, now)
      const [after] = (await knex().raw(`select metadata from customer where id = ?`, [deleted!.id])).rows
      expect(Object.keys(after.metadata).sort()).toEqual(["account_deleted_at", "os_notified", "os_notified_at"])
    })
  },
})
