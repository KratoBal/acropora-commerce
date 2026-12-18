import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { WEBSHOP_MAIL_OUTBOX_MODULE } from ".."
import UnasClosingSend from "../models/unas-closing-send"
import WebshopMailOutbox from "../models/webshop-mail-outbox"
import WebshopMailOutboxModuleService from "../service"
import { scrubAccountMails, scrubDeletedAccountsMails } from "../../../workflows/utils/account-deletion/mail-scrub"

jest.setTimeout(120_000)

/*
  THE DELETED ACCOUNT'S ADDRESS LEAVES THE OUTBOX AND THE NOTIFICATIONS, on a real Postgres (barracuda 76262 and 76280, acrobot 76264 and
  76282). TEST_TYPE=integration:modules with DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it. The module runner makes the
  outbox; the `customer` and `notification` tables are stood in with the columns the scrub reads (Medusa's own modules are not loaded here).

  WHAT TURNS IT RED: an account mail keeping its address or facts; an unsent account mail left to go (not discarded); a row a sender holds
  now emptied under it; an ORDER mail or notification touched; the deletion mail emptied before it went out; a row held at the deletion
  or a sent deletion mail never emptied by the later round; a living (or a merely soft-deleted, not account-deleted) customer's rows emptied.
*/
moduleIntegrationTestRunner<WebshopMailOutboxModuleService>({
  moduleName: WEBSHOP_MAIL_OUTBOX_MODULE,
  resolve: "./src/modules/webshop-mail-outbox",
  pathToMigrations: "./src/modules/webshop-mail-outbox/migrations",
  moduleModels: [WebshopMailOutbox, UnasClosingSend],
  testSuite: ({ MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const ADDRESS = "marta@example.hu"
    const outbox = async (id: string, values: Record<string, unknown>) =>
      knex().raw(
        `insert into webshop_mail_outbox (id, template, facts, facts_version, "to", resource_id, idempotency_key, sent_at, discarded_at, claimed_until)
         values (?, ?, ?::jsonb, 1, ?, ?, ?, ?, ?, ?)`,
        [id, values.template, JSON.stringify({ customer: { email: ADDRESS } }), ADDRESS, values.resource, `${id}-key`,
          values.sent ?? null, values.discarded ?? null, values.claimed ?? null]
      )
    const notification = async (id: string, resource: string) =>
      knex().raw(
        `insert into notification (id, "to", data, provider_data, resource_id) values (?, ?, ?::jsonb, ?::jsonb, ?)`,
        [id, ADDRESS, JSON.stringify({ email: ADDRESS }), JSON.stringify({ subject: ADDRESS }), resource]
      )
    const outboxState = async () =>
      Object.fromEntries(
        (await knex().raw(`select id, "to", facts::text as facts, discarded_at is not null as discarded, discarded_by from webshop_mail_outbox`))
          .rows.map((r: any) => [r.id, { to: r.to, facts: r.facts, discarded: r.discarded, by: r.discarded_by }])
      )
    const notificationState = async () =>
      Object.fromEntries(
        (await knex().raw(`select id, "to", data is null and provider_data is null as empty from notification`)).rows.map((r: any) => [
          r.id,
          { to: r.to, empty: r.empty },
        ])
      )

    // the runner sets the ORM up per test (a beforeAll runs before it): the stand-in tables are made inside the test
    const standIns = async () => {
      await knex().raw(`create table if not exists customer (id text primary key, metadata jsonb, deleted_at timestamptz)`)
      await knex().raw(
        `create table if not exists notification (id text primary key, "to" text not null, data jsonb, provider_data jsonb, resource_id text,
           updated_at timestamptz not null default now(), deleted_at timestamptz)`
      )
      // the collecting test shop's copies (task teszt-levelgyujto-commerce), with the columns the scrub reads
      await knex().raw(`create table if not exists test_mail (id text primary key, resource_id text, deleted_at timestamptz)`)
    }
    // the scrub decides by the shop: a non-collecting test shop (the old redirect way) never touches test_mail
    const OLD_WAY = { ACROPORA_WEBSHOP_MAIL_SINK: "redirect" }

    describe("the deleted account's mail rows", () => {
      it("A empties the account's own rows at the deletion; the later round takes the held one and the sent deletion mail; orders and the living stay", async () => {
        const past = new Date(Date.now() - 60_000)
        const future = new Date(Date.now() + 10 * 60_000)
        await standIns()
        // cus_1: being deleted now; cus_2: living; cus_3: deleted earlier; cus_4: soft-deleted, but not by the account deletion
        await knex().raw(
          `insert into customer (id, metadata, deleted_at) values
             ('cus_1', '{"account_deleted_at":"2026-12-17T18:00:00Z","os_notified":false}', now()),
             ('cus_2', null, null),
             ('cus_3', '{"account_deleted_at":"2026-12-16T10:00:00Z","os_notified":true}', now()),
             ('cus_4', '{"merged":true}', now())`
        )
        await outbox("a-registered-sent", { template: "customer-registered", resource: "cus_1", sent: past })
        await outbox("b-password-unsent", { template: "password-changed", resource: "cus_1" })
        await outbox("c-updated-held", { template: "customer-updated", resource: "cus_1", claimed: future })
        await outbox("d-order-mail", { template: "order-placed", resource: "order_1" })
        await outbox("e-living-account", { template: "customer-registered", resource: "cus_2", sent: past })
        await outbox("f-deletion-unsent", { template: "customer-deleted", resource: "cus_1" })
        await outbox("g-deletion-sent", { template: "customer-deleted", resource: "cus_3", sent: past })
        await outbox("h-other-soft-deleted", { template: "customer-registered", resource: "cus_4", sent: past })
        await notification("n-account", "cus_1")
        await notification("n-order", "order_1")
        await notification("n-living", "cus_2")
        await notification("n-earlier-deleted", "cus_3")

        // A: the deletion of cus_1
        expect(await scrubAccountMails(knex(), "cus_1", new Date(), OLD_WAY)).toBe(2)
        let rows = await outboxState()
        expect(rows["a-registered-sent"]).toEqual({ to: "", facts: "{}", discarded: false, by: null })
        expect(rows["b-password-unsent"]).toEqual({ to: "", facts: "{}", discarded: true, by: "account_deleted" })
        expect(rows["c-updated-held"].to).toBe(ADDRESS)
        expect(rows["f-deletion-unsent"].to).toBe(ADDRESS)
        let notes = await notificationState()
        expect(notes["n-account"]).toEqual({ to: "", empty: true })
        expect(notes["n-earlier-deleted"].to).toBe(ADDRESS)

        // the later round: the held row was let go, the earlier deletion mail went out
        await knex().raw(`update webshop_mail_outbox set claimed_until = null, sent_at = now() where id = 'c-updated-held'`)
        expect(await scrubDeletedAccountsMails(knex(), new Date(), OLD_WAY)).toEqual({ outbox: 2, notifications: 1 })
        rows = await outboxState()
        expect(rows["c-updated-held"]).toMatchObject({ to: "", facts: "{}" })
        expect(rows["g-deletion-sent"]).toMatchObject({ to: "", facts: "{}" })
        // the unsent deletion mail must still reach its address
        expect(rows["f-deletion-unsent"].to).toBe(ADDRESS)
        notes = await notificationState()
        expect(notes["n-earlier-deleted"]).toEqual({ to: "", empty: true })

        // never touched: the order mail and notification, the living account, the soft-deleted one that is not an account deletion
        expect(rows["d-order-mail"].to).toBe(ADDRESS)
        expect(rows["e-living-account"].to).toBe(ADDRESS)
        expect(rows["h-other-soft-deleted"].to).toBe(ADDRESS)
        expect(notes["n-order"].to).toBe(ADDRESS)
        expect(notes["n-living"].to).toBe(ADDRESS)

        // once the deletion mail goes out, the round empties it too; then a second round changes nothing
        await knex().raw(`update webshop_mail_outbox set sent_at = now() where id = 'f-deletion-unsent'`)
        expect(await scrubDeletedAccountsMails(knex(), new Date(), OLD_WAY)).toEqual({ outbox: 1, notifications: 0 })
        expect((await outboxState())["f-deletion-unsent"].to).toBe("")
        expect(await scrubDeletedAccountsMails(knex(), new Date(), OLD_WAY)).toEqual({ outbox: 0, notifications: 0 })
        expect(await scrubAccountMails(knex(), "cus_1", new Date(), OLD_WAY)).toBe(0)
      })

      it("a collecting test shop deletes the deleted account's collected copies, nothing else; production and the old way never touch them", async () => {
        await standIns()
        await knex().raw(`delete from customer; delete from test_mail`)
        await knex().raw(
          `insert into customer (id, metadata, deleted_at) values
             ('cus_1', '{"account_deleted_at":"2026-12-17T18:00:00Z"}', now()),
             ('cus_2', null, null),
             ('cus_3', '{"account_deleted_at":"2026-12-16T10:00:00Z"}', now())`
        )
        await knex().raw(
          `insert into test_mail (id, resource_id) values ('t-account', 'cus_1'), ('t-order', 'order_1'), ('t-living', 'cus_2'), ('t-earlier', 'cus_3')`
        )
        const left = async () => (await knex().raw(`select id from test_mail order by id`)).rows.map((r: any) => r.id)
        for (const env of [OLD_WAY, { ACROPORA_SHOP_ENV: "production" }]) {
          await scrubAccountMails(knex(), "cus_1", new Date(), env)
          await scrubDeletedAccountsMails(knex(), new Date(), env)
          expect(await left()).toEqual(["t-account", "t-earlier", "t-living", "t-order"])
        }
        await scrubAccountMails(knex(), "cus_1", new Date(), {})
        expect(await left()).toEqual(["t-earlier", "t-living", "t-order"])
        await scrubDeletedAccountsMails(knex(), new Date(), {})
        expect(await left()).toEqual(["t-living", "t-order"])
      })
    })
  },
})
