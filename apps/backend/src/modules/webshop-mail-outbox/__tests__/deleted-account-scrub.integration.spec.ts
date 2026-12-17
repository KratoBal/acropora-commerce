import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { WEBSHOP_MAIL_OUTBOX_MODULE } from ".."
import UnasClosingSend from "../models/unas-closing-send"
import WebshopMailOutbox from "../models/webshop-mail-outbox"
import WebshopMailOutboxModuleService from "../service"
import { scrubAccountMails, scrubSentDeletionMails } from "../../../workflows/utils/account-deletion/mail-scrub"

jest.setTimeout(120_000)

/*
  THE DELETED ACCOUNT'S ADDRESS LEAVES THE OUTBOX, on a real Postgres (barracuda 76262, acrobot 76264). TEST_TYPE=integration:modules with
  DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it.

  WHAT TURNS IT RED: an account mail keeping its address or facts; an unsent account mail left to go (not discarded); a row a sender holds now
  emptied under it; an ORDER mail touched; the deletion mail emptied before it went out; a sent deletion mail keeping its address.
*/
moduleIntegrationTestRunner<WebshopMailOutboxModuleService>({
  moduleName: WEBSHOP_MAIL_OUTBOX_MODULE,
  resolve: "./src/modules/webshop-mail-outbox",
  pathToMigrations: "./src/modules/webshop-mail-outbox/migrations",
  moduleModels: [WebshopMailOutbox, UnasClosingSend],
  testSuite: ({ MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const row = async (id: string, values: Record<string, unknown>) =>
      knex().raw(
        `insert into webshop_mail_outbox (id, template, facts, facts_version, "to", resource_id, idempotency_key, sent_at, discarded_at, claimed_until)
         values (?, ?, ?::jsonb, 1, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          values.template,
          JSON.stringify({ customer: { email: "marta@example.hu" } }),
          "marta@example.hu",
          values.resource,
          `${id}-key`,
          values.sent ?? null,
          values.discarded ?? null,
          values.claimed ?? null,
        ]
      )
    const state = async () =>
      Object.fromEntries(
        (
          await knex().raw(
            `select id, "to", facts::text as facts, discarded_at is not null as discarded, discarded_by from webshop_mail_outbox order by id`
          )
        ).rows.map((r: any) => [r.id, { to: r.to, facts: r.facts, discarded: r.discarded, by: r.discarded_by }])
      )

    describe("the deleted account's outbox rows", () => {
      it("A empties the account's own mails (discarding the unsent), leaves a held one, the orders and the deletion mail; B empties the deletion mail once it went out", async () => {
        const past = new Date(Date.now() - 60_000)
        const future = new Date(Date.now() + 10 * 60_000)
        await row("a-registered-sent", { template: "customer-registered", resource: "cus_1", sent: past })
        await row("b-password-unsent", { template: "password-changed", resource: "cus_1" })
        await row("c-updated-held", { template: "customer-updated", resource: "cus_1", claimed: future })
        await row("d-order-mail", { template: "order-placed", resource: "order_1" })
        await row("e-other-account", { template: "customer-registered", resource: "cus_2", sent: past })
        await row("f-deletion-unsent", { template: "customer-deleted", resource: "cus_1" })
        await row("g-deletion-sent", { template: "customer-deleted", resource: "cus_3", sent: past })

        expect(await scrubAccountMails(knex(), "cus_1", new Date())).toBe(2)
        let after = await state()
        expect(after["a-registered-sent"]).toEqual({ to: "", facts: "{}", discarded: false, by: null })
        expect(after["b-password-unsent"]).toEqual({ to: "", facts: "{}", discarded: true, by: "account_deleted" })
        expect(after["c-updated-held"].to).toBe("marta@example.hu")
        expect(after["d-order-mail"].to).toBe("marta@example.hu")
        expect(after["e-other-account"].to).toBe("marta@example.hu")
        expect(after["f-deletion-unsent"].to).toBe("marta@example.hu")

        expect(await scrubSentDeletionMails(knex())).toBe(1)
        after = await state()
        expect(after["g-deletion-sent"]).toMatchObject({ to: "", facts: "{}" })
        // the unsent deletion mail must still reach its address
        expect(after["f-deletion-unsent"].to).toBe("marta@example.hu")
        // a second run changes nothing
        expect(await scrubAccountMails(knex(), "cus_1", new Date())).toBe(0)
        expect(await scrubSentDeletionMails(knex())).toBe(0)
      })
    })
  },
})
