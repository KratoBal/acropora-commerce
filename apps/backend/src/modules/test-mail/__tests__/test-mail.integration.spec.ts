import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { TEST_MAIL_MODULE } from ".."
import { Migration20261218130000 } from "../migrations/Migration20261218130000"
import TestMail from "../models/test-mail"
import TestMailModuleService from "../service"

jest.setTimeout(120_000)

/*
  THE TEST MAIL COLLECTOR ON A REAL POSTGRES (task teszt-levelgyujto-commerce), the schema from the migration file.
  TEST_TYPE=integration:modules with DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it.

  WHAT TURNS THIS RED: a retried mail (same key) kept twice, or twenty at once kept more than once; a mail without a key refused or
  folded into another; the real recipient or the body lost; the migration failing a second time.
*/
moduleIntegrationTestRunner<TestMailModuleService>({
  moduleName: TEST_MAIL_MODULE,
  resolve: "./src/modules/test-mail",
  pathToMigrations: "./src/modules/test-mail/migrations",
  moduleModels: [TestMail],
  testSuite: ({ service, MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const mail = (key: string | null) => ({
      template: "order-placed",
      trigger_type: "order-placed",
      resource_type: "order",
      resource_id: "order_1",
      idempotency_key: key,
      to: "vevo@example.hu",
      subject: "Tárgy",
      text: "Szöveg",
      html: "<p>Szöveg</p>",
    })

    describe("the collector on a real database", () => {
      it("the migration runs a second time without an error", async () => {
        const statements: string[] = []
        const again = Object.create(Migration20261218130000.prototype) as Migration20261218130000
        ;(again as any).addSql = (sql: string) => statements.push(sql)
        await again.up()
        for (const sql of statements) await knex().raw(sql)
      })

      it("one key is kept once; the retry gets the kept row's id", async () => {
        const first = await service.capture(mail("k1"))
        const second = await service.capture(mail("k1"))
        expect(first.kept).toBe(true)
        expect(second).toEqual({ id: first.id, kept: false })
        const [row] = await service.listTestMails({ idempotency_key: "k1" })
        expect(row).toMatchObject({ to: "vevo@example.hu", subject: "Tárgy", text: "Szöveg", html: "<p>Szöveg</p>", template: "order-placed" })
      })

      it("twenty of one key at once: one row, every send answered (a race on the unique index is a retry, not a failure)", async () => {
        const results = await Promise.all(Array.from({ length: 20 }, () => service.capture(mail("k20"))))
        const rows = await service.listTestMails({ idempotency_key: "k20" })
        expect(rows).toHaveLength(1)
        // every send succeeds (a retry is not a failure), exactly one of them kept it, and all name the same row
        expect(results.filter((r) => r.kept)).toHaveLength(1)
        expect(new Set(results.map((r) => r.id))).toEqual(new Set([rows[0].id]))
      })

      it("mails without a key are each kept", async () => {
        await service.capture(mail(null))
        await service.capture(mail(null))
        expect(await service.listTestMails({ idempotency_key: null })).toHaveLength(2)
      })
    })
  },
})
