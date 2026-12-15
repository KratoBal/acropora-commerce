import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { WEBSHOP_MAIL_OUTBOX_MODULE } from ".."
import { Migration20261215230000 } from "../migrations/Migration20261215230000"
import UnasClosingSend from "../models/unas-closing-send"
import WebshopMailOutbox from "../models/webshop-mail-outbox"
import WebshopMailOutboxModuleService from "../service"

jest.setTimeout(120_000)

/*
  THE CLOSING MAIL'S RESERVATIONS ON A REAL POSTGRES (V1 K6; barracuda 74868), the schema from the migration files.
  TEST_TYPE=integration:modules with DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it.

  WHAT TURNS THIS RED: two runs at once both reserving one customer; a settle that moves a row it did not reserve, or overwrites a sent
  one; a sure refusal that keeps the customer reserved, or an unknown one that releases it; the migration failing a second time.
*/
moduleIntegrationTestRunner<WebshopMailOutboxModuleService>({
  moduleName: WEBSHOP_MAIL_OUTBOX_MODULE,
  resolve: "./src/modules/webshop-mail-outbox",
  pathToMigrations: "./src/modules/webshop-mail-outbox/migrations",
  moduleModels: [WebshopMailOutbox, UnasClosingSend],
  testSuite: ({ service, MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()

    describe("the closing mail's reservations on a real database", () => {
      it("the migration runs a second time without an error", async () => {
        const statements: string[] = []
        const again = Object.create(Migration20261215230000.prototype) as Migration20261215230000
        ;(again as any).addSql = (sql: string) => statements.push(sql)
        await again.up()
        for (const sql of statements) await knex().raw(sql)
      })

      it("twenty reservations of one customer at once: exactly one takes it", async () => {
        const results = await Promise.all(Array.from({ length: 20 }, () => service.reserveUnasClosing("unas-closing:unas:1")))
        expect(results.filter(Boolean)).toHaveLength(1)
        expect(Object.fromEntries(await service.unasClosingStates())).toEqual({ "unas-closing:unas:1": "sending" })
      })

      it("sent and uncertain stay reserved; released frees the customer; only a run's own reservation moves", async () => {
        for (const id of ["2", "3", "4"]) expect(await service.reserveUnasClosing(`unas-closing:unas:${id}`)).toBe(true)
        expect(await service.settleUnasClosing("unas-closing:unas:2", "sent")).toBe(true)
        expect(await service.settleUnasClosing("unas-closing:unas:3", "uncertain")).toBe(true)
        expect(await service.settleUnasClosing("unas-closing:unas:4", "released")).toBe(true)
        const states = Object.fromEntries(await service.unasClosingStates())
        expect(states).toMatchObject({ "unas-closing:unas:2": "sent", "unas-closing:unas:3": "uncertain" })
        expect(states["unas-closing:unas:4"]).toBeUndefined()
        // a sent or an uncertain customer is never reserved again; a released one is
        expect(await service.reserveUnasClosing("unas-closing:unas:2")).toBe(false)
        expect(await service.reserveUnasClosing("unas-closing:unas:3")).toBe(false)
        expect(await service.reserveUnasClosing("unas-closing:unas:4")).toBe(true)
        // a settle never moves a row that is not `sending`, and never one that is not there
        expect(await service.settleUnasClosing("unas-closing:unas:2", "released")).toBe(false)
        expect(await service.settleUnasClosing("unas-closing:unas:3", "sent")).toBe(false)
        expect(await service.settleUnasClosing("unas-closing:unas:none", "sent")).toBe(false)
        const sent = (await knex().raw(`select sent_at is not null as has from unas_closing_send where key = 'unas-closing:unas:2'`)).rows
        expect(sent).toEqual([{ has: true }])
      })
    })
  },
})
