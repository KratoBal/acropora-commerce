import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { NEWSLETTER_MODULE } from ".."
import { BREVO_SYNC_MAX_ATTEMPTS, claimDueSyncs } from "../brevo-sync"
import { Migration20261215170000 } from "../migrations/Migration20261215170000"
import NewsletterBrevoSync from "../models/newsletter-brevo-sync"
import NewsletterSubscriber from "../models/newsletter-subscriber"
import NewsletterModuleService from "../service"
import { IMPORT_SOURCE, applyNewsletterImport } from "../../../workflows/utils/newsletter-import/mailchimp-export"

jest.setTimeout(120_000)

/*
  THE BREVO SYNC'S SQL ON A REAL POSTGRES (card 33d257e5, S1), the schema from the migration files. TEST_TYPE=integration:modules with
  DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it.

  WHAT TURNS THIS RED: a second change adds a second row instead of marking the one; two job instances take the same row (barracuda
  73993, 2); a send cleans a row the subscriber changed meanwhile; a failure that is not counted, or not given up on after the last try;
  a dead row that a new change does not bring back; the migration failing a second time.
*/
moduleIntegrationTestRunner<NewsletterModuleService>({
  moduleName: NEWSLETTER_MODULE,
  resolve: "./src/modules/newsletter",
  pathToMigrations: "./src/modules/newsletter/migrations",
  moduleModels: [NewsletterSubscriber, NewsletterBrevoSync],
  testSuite: ({ service, MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const rows = async () =>
      (
        await knex().raw(
          `select subscriber_id, dirty_at is not null as dirty, attempts, dead_at is not null as dead, failure_kind, synced_action,
                  claimed_until is not null as claimed
             from newsletter_brevo_sync order by subscriber_id`
        )
      ).rows

    describe("the Brevo sync on a real database", () => {
      it("the migration runs a second time without an error", async () => {
        const statements: string[] = []
        const again = Object.create(Migration20261215170000.prototype) as Migration20261215170000
        ;(again as any).addSql = (sql: string) => statements.push(sql)
        await again.up()
        for (const sql of statements) await knex().raw(sql)
      })

      it("a change marks the subscriber's one row; a second change keeps one row; a claim takes it once", async () => {
        await service.markForBrevoSync("nlsub_a")
        await service.markForBrevoSync("nlsub_a")
        await service.markForBrevoSync("nlsub_b")
        expect(await rows()).toMatchObject([
          { subscriber_id: "nlsub_a", dirty: true, attempts: 0 },
          { subscriber_id: "nlsub_b", dirty: true, attempts: 0 },
        ])
        const first = await service.claimBrevoSyncs(10)
        expect(first.map((c) => c.subscriber_id).sort()).toEqual(["nlsub_a", "nlsub_b"])
        // held: a second claim right after takes nothing
        expect(await service.claimBrevoSyncs(10)).toEqual([])
      })

      it("two job instances at once never take the same row, and the second does not wait for the first", async () => {
        for (let i = 0; i < 20; i++) await service.markForBrevoSync(`nlsub_race_${String(i).padStart(2, "0")}`)
        // two REAL concurrent transactions: A holds its claim uncommitted while B claims (a Promise.all on the service runs them one
        // after the other on one connection, and would not measure the race)
        const a = await knex().transaction()
        const b = await knex().transaction()
        try {
          const first = await claimDueSyncs(a, 15)
          await b.raw(`set local statement_timeout = '3s'`)
          const second = await claimDueSyncs(b, 15)
          const ids = [...first, ...second].map((c) => c.id)
          expect([first.length, second.length]).toEqual([15, 5])
          expect(new Set(ids).size).toBe(20)
        } finally {
          await a.rollback()
          await b.rollback()
        }
      })

      it("a send cleans the row only if the subscriber did not change meanwhile; otherwise it stays dirty and due", async () => {
        await service.markForBrevoSync("nlsub_c")
        const [claim] = await service.claimBrevoSyncs(1)
        expect(await service.finishBrevoSyncSent(claim!, "upsert")).toBe(true)
        expect((await rows()).find((r: any) => r.subscriber_id === "nlsub_c")).toMatchObject({
          dirty: false,
          synced_action: "upsert",
          claimed: false,
        })

        await service.markForBrevoSync("nlsub_c")
        const [again] = await service.claimBrevoSyncs(1)
        await service.markForBrevoSync("nlsub_c") // the subscriber left while the upsert was on its way
        expect(await service.finishBrevoSyncSent(again!, "upsert")).toBe(false)
        expect((await rows()).find((r: any) => r.subscriber_id === "nlsub_c")).toMatchObject({ dirty: true, claimed: false })
        const [next] = await service.claimBrevoSyncs(1)
        expect(next?.subscriber_id).toBe("nlsub_c")
      })

      // barracuda on #1087: the mark and the subscriber's write are two transactions; a job run that falls between them reads the OLD
      // state, sends it and cleans the row. The leaving must still reach Brevo: the row has to be dirty after the leaving is written.
      it("a job run between the leaving's mark and its write does not lose the leaving", async () => {
        const [sub] = await service.createNewsletterSubscribers([
          {
            email: "race@example.test",
            name: "Verseny",
            consent_text: "x",
            consent_version: "v",
            consented_at: new Date(),
            source: "footer",
            status: "confirmed",
            confirmed_at: new Date(),
            unsubscribe_token: "race-token",
          },
        ])
        // clean start: the subscriber is on the list in our copy
        await service.markForBrevoSync(sub!.id)
        const [initial] = (await service.claimBrevoSyncs(50)).filter((c) => c.subscriber_id === sub!.id)
        await service.finishBrevoSyncSent(initial!, "upsert")

        const seen: string[] = []
        // the runner hands out a proxy, so the write is caught on the class: `this` inside `unsubscribeByToken` is the real instance
        const proto = NewsletterModuleService.prototype as any
        const write = proto.updateNewsletterSubscribers
        proto.updateNewsletterSubscribers = async function (this: unknown, ...args: unknown[]) {
          // the job, between the leaving's first mark and its write: claim, read the subscriber, send, clean
          const claims = (await service.claimBrevoSyncs(50)).filter((c) => c.subscriber_id === sub!.id)
          for (const claim of claims) {
            const [now] = await service.listNewsletterSubscribers({ id: sub!.id }, { take: 1 })
            seen.push(String((now as any).status))
            await service.finishBrevoSyncSent(claim, "upsert")
          }
          return write.apply(this, args)
        }
        try {
          expect(await service.unsubscribeByToken("race-token")).toEqual({ result: "unsubscribed" })
        } finally {
          proto.updateNewsletterSubscribers = write
        }
        // the race did happen: the job read the subscriber still confirmed and cleaned the row
        expect(seen).toEqual(["confirmed"])
        // and the leaving is still on its way to Brevo
        const [row] = (
          await knex().raw(`select dirty_at is not null as dirty from newsletter_brevo_sync where subscriber_id = ?`, [sub!.id])
        ).rows
        expect(row).toEqual({ dirty: true })
      })

      // the account deletion's leaving (2026-12-17): any state leaves, by the address in any case, recorded with its source, the Brevo copy marked
      it("a leaving by the deleted account's address: a confirmed and a pending one leave, a left one is not touched again", async () => {
        const base = { name: "Torles", consent_text: "x", consent_version: "v", consented_at: new Date(), source: "footer" }
        const [confirmed, pending] = await service.createNewsletterSubscribers([
          { ...base, email: "del-c@example.test", status: "confirmed", confirmed_at: new Date(), unsubscribe_token: "del-c" },
          { ...base, email: "del-p@example.test", status: "pending", unsubscribe_token: "del-p" },
        ])
        const at = new Date()
        expect(await service.unsubscribeByEmail(" DEL-C@example.test ", at)).toBe(true)
        expect(await service.unsubscribeByEmail("del-p@example.test", at)).toBe(true)
        expect(await service.unsubscribeByEmail("del-c@example.test", at)).toBe(false)
        expect(await service.unsubscribeByEmail("nobody@example.test", at)).toBe(false)
        const rows = (
          await knex().raw(
            `select s.email, s.status, s.unsubscribed_via, b.dirty_at is not null as dirty
               from newsletter_subscriber s left join newsletter_brevo_sync b on b.subscriber_id = s.id where s.id in (?, ?) order by s.email`,
            [confirmed!.id, pending!.id]
          )
        ).rows
        expect(rows).toEqual([
          { email: "del-c@example.test", status: "unsubscribed", unsubscribed_via: "account_deleted", dirty: true },
          { email: "del-p@example.test", status: "unsubscribed", unsubscribed_via: "account_deleted", dirty: true },
        ])
      })

      // S2: the webhook's leaving, and the two counts its surge stop reads, on the real table
      it("a leaving through Brevo: only a confirmed subscriber, recorded with its source, the Brevo copy marked; the surge counts it", async () => {
        const base = {
          name: "Webhook",
          consent_text: "x",
          consent_version: "v",
          consented_at: new Date(),
          source: "footer",
        }
        const [confirmed, pending] = await service.createNewsletterSubscribers([
          { ...base, email: "hook-c@example.test", status: "confirmed", confirmed_at: new Date(), unsubscribe_token: "hook-c" },
          { ...base, email: "hook-p@example.test", status: "pending", unsubscribe_token: "hook-p" },
        ])
        const at = new Date()
        expect(await service.unsubscribeViaBrevo(pending!.id, at)).toBe(false)
        expect(await service.unsubscribeViaBrevo(confirmed!.id, at)).toBe(true)
        expect(await service.unsubscribeViaBrevo(confirmed!.id, at)).toBe(false)
        const [row] = (
          await knex().raw(
            `select s.status, s.unsubscribed_via, b.dirty_at is not null as dirty
               from newsletter_subscriber s left join newsletter_brevo_sync b on b.subscriber_id = s.id where s.id = ?`,
            [confirmed!.id]
          )
        ).rows
        expect(row).toEqual({ status: "unsubscribed", unsubscribed_via: "brevo", dirty: true })
        const [pendingRow] = await service.listNewsletterSubscribers({ id: pending!.id }, { take: 1 })
        expect((pendingRow as any).status).toBe("pending")

        const hourAgo = new Date(at.getTime() - 60 * 60 * 1000)
        const [, lastHour] = await service.listAndCountNewsletterSubscribers(
          { unsubscribed_via: "brevo", unsubscribed_at: { $gte: hourAgo } },
          { take: 1 }
        )
        const [, earlier] = await service.listAndCountNewsletterSubscribers(
          { unsubscribed_via: "brevo", unsubscribed_at: { $gte: new Date(at.getTime() + 1000) } },
          { take: 1 }
        )
        expect([lastHour, earlier]).toEqual([1, 0])
        // the shop's own link records its source too
        expect(await service.unsubscribeByToken("hook-p")).toEqual({ result: "unsubscribed" })
        const [viaLink] = await service.listNewsletterSubscribers({ id: pending!.id }, { take: 1 })
        expect((viaLink as any).unsubscribed_via).toBe("link")
      })

      // S3: the Mailchimp import's write, on the real table: the address filter as a list, the new columns, and the Brevo mark
      it("the Mailchimp import writes confirmed and unsubscribed rows, marks only the confirmed, and leaves an existing address", async () => {
        const [kept] = await service.createNewsletterSubscribers([
          {
            email: "imp-kept@example.test",
            name: "Marad",
            consent_text: "x",
            consent_version: "v",
            consented_at: new Date(),
            source: "footer",
            status: "unsubscribed",
            unsubscribed_at: new Date(),
            unsubscribe_token: "imp-kept",
          },
        ])
        const when = new Date("2024-03-04T12:34:56Z")
        const base = { name: "Import", consent_text: "Mailchimp", consented_at: when, file: "subscribed.csv" as const }
        const done = await applyNewsletterImport(
          service as never,
          [
            { ...base, email: "imp-ok@example.test", status: "confirmed", confirmed_at: when, unsubscribed_at: null },
            { ...base, email: "imp-kept@example.test", status: "confirmed", confirmed_at: when, unsubscribed_at: null },
            { ...base, email: "imp-left@example.test", status: "unsubscribed", confirmed_at: when, unsubscribed_at: when, file: "cleaned.csv" },
          ],
          () => `tok-${Math.random()}`
        )
        expect(done).toEqual({ created: 2, marked: 1, appeared_meanwhile: 1, left: 0 })
        const rows = (
          await knex().raw(
            `select s.email, s.status, s.source, s.unsubscribed_via, b.dirty_at is not null as marked
               from newsletter_subscriber s left join newsletter_brevo_sync b on b.subscriber_id = s.id
              where s.email like 'imp-%' order by s.email`
          )
        ).rows
        expect(rows).toEqual([
          { email: "imp-kept@example.test", status: "unsubscribed", source: "footer", unsubscribed_via: null, marked: false },
          { email: "imp-left@example.test", status: "unsubscribed", source: IMPORT_SOURCE, unsubscribed_via: "import", marked: false },
          { email: "imp-ok@example.test", status: "confirmed", source: IMPORT_SOURCE, unsubscribed_via: null, marked: true },
        ])
        expect(kept!.id).toBeTruthy()
      })

      it("failures are counted and retried later; after the last one the row is dead, and a new change brings it back", async () => {
        await service.markForBrevoSync("nlsub_d")
        let [claim] = await service.claimBrevoSyncs(1)
        expect(await service.finishBrevoSyncFailed(claim!, "BREVO_UPSERT_FAILED_503")).toBe("retry")
        expect((await rows()).find((r: any) => r.subscriber_id === "nlsub_d")).toMatchObject({
          dirty: true,
          attempts: 1,
          failure_kind: "BREVO_UPSERT_FAILED_503",
          claimed: false,
        })
        // not due yet: the retry waits
        expect(await service.claimBrevoSyncs(1)).toEqual([])

        // the last try: simulate the earlier ones
        await knex().raw(`update newsletter_brevo_sync set attempts = ?, next_attempt_at = now() where subscriber_id = 'nlsub_d'`, [
          BREVO_SYNC_MAX_ATTEMPTS - 1,
        ])
        ;[claim] = await service.claimBrevoSyncs(1)
        expect(await service.finishBrevoSyncFailed(claim!, "BREVO_UPSERT_FAILED_401")).toBe("dead")
        expect((await rows()).find((r: any) => r.subscriber_id === "nlsub_d")).toMatchObject({ dead: true })
        expect(await service.claimBrevoSyncs(1)).toEqual([])

        await service.markForBrevoSync("nlsub_d")
        expect((await rows()).find((r: any) => r.subscriber_id === "nlsub_d")).toMatchObject({
          dead: false,
          attempts: 0,
          failure_kind: null,
        })
        expect((await service.claimBrevoSyncs(1))[0]?.subscriber_id).toBe("nlsub_d")
      })
    })
  },
})
