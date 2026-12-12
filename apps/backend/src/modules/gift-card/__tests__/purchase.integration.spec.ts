import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { GIFT_CARD_MODULE } from ".."
import { Migration20261212210000 } from "../migrations/Migration20261212210000"
import GiftCard from "../models/gift-card"
import GiftCardDesign from "../models/gift-card-design"
import GiftCardPurchase from "../models/gift-card-purchase"
import GiftCardTransaction from "../models/gift-card-transaction"
import type GiftCardModuleService from "../service"
import { GIFT_CARD_OPEN_FILTER } from "../../../workflows/utils/gift-card-purchase-operations"

jest.setTimeout(120_000)

/*
  THE PURCHASE'S RAW SQL ON A REAL POSTGRES (card fc2b3d19, S2; barracuda 71289, before money-moving code merges). The schema comes from
  the module's MIGRATION FILES (`pathToMigrations`), not from the models, so the migration itself is what is measured. Run with
  TEST_TYPE=integration:modules and DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it.

  MI PIROSÍT: a részleges egyedi indexre épülő `on conflict` nem fogadja el a predikátumot; egy rendelés két sort kap; két egyidejű
  kiadás két kártyát ad; egy rossz kiinduló állapotból lépés mégis átír; egy fehérlistás oszlop nem létezik a táblán; a migráció
  másodszor futtatva hibázik; a kiadott kód nem a tárolt hash-re illik.
*/

const RECORD = {
  order_id: "order_int_1",
  display_id: 701,
  design_id: "karacsony",
  amount: 10_000,
  message: "Boldog karácsonyt!",
  from_name: "Anna",
  buyer_email: "vevo@example.test",
  recipient_email: "cimzett@example.test",
  to_self: false,
  send_at: null,
  expires_at: new Date("2027-12-12T20:00:00.000Z"),
}

moduleIntegrationTestRunner<GiftCardModuleService>({
  moduleName: GIFT_CARD_MODULE,
  resolve: "./src/modules/gift-card",
  // the spec's own model instances: the runner loading them again discovers every entity twice
  moduleModels: [GiftCard, GiftCardTransaction, GiftCardPurchase, GiftCardDesign],
  pathToMigrations: "./src/modules/gift-card/migrations",
  testSuite: ({ service, MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const purchaseRows = async (orderId: string) =>
      (await knex().raw(`select * from gift_card_purchase where order_id = ? and deleted_at is null`, [orderId])).rows

    describe("the gift card purchase on a real database", () => {
      it("the migration runs a second time without an error", async () => {
        const statements: string[] = []
        const again = Object.create(Migration20261212210000.prototype) as Migration20261212210000
        ;(again as any).addSql = (sql: string) => statements.push(sql)
        await again.up()
        expect(statements.length).toBeGreaterThan(3)
        for (const sql of statements) await knex().raw(sql)
      })

      it("records an order once: the second call is false, one row stays", async () => {
        expect(await service.recordGiftCardPurchase(RECORD)).toBe(true)
        expect(await service.recordGiftCardPurchase({ ...RECORD, amount: 20_000 })).toBe(false)
        const rows = await purchaseRows(RECORD.order_id)
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({ state: "placed", amount: 10_000, to_self: false, attempts: 0 })
      })

      it("a step from the wrong state is false and changes nothing; every whitelisted column exists and is written", async () => {
        await service.recordGiftCardPurchase({ ...RECORD, order_id: "order_int_2" })
        const [row] = await purchaseRows("order_int_2")
        expect(await service.stepGiftCardPurchase({ id: row.id, from: "paid", to: "issuing" })).toBe(false)
        expect((await purchaseRows("order_int_2"))[0].state).toBe("placed")
        const at = new Date("2026-12-12T21:00:00.000Z")
        const patch = {
          gift_card_id: "gcard_x",
          captured_at: at,
          issued_at: at,
          sent_at: at,
          confirmed_at: at,
          notified_at: at,
          attempts: 3,
          next_attempt_at: at,
          last_error: "x",
        }
        expect(await service.stepGiftCardPurchase({ id: row.id, from: "placed", to: "paid", patch })).toBe(true)
        const after = (await purchaseRows("order_int_2"))[0]
        expect(after.state).toBe("paid")
        // a raw select gives a timestamptz back as text ("2026-12-12 22:00:00+01"): compared as the instant it names
        for (const [column, value] of Object.entries(patch))
          expect(value instanceof Date ? new Date(after[column]).getTime() : after[column]).toEqual(value instanceof Date ? value.getTime() : value)
        // null clears a column
        expect(await service.stepGiftCardPurchase({ id: row.id, from: "paid", to: "paid", patch: { gift_card_id: null, last_error: null } })).toBe(true)
        expect((await purchaseRows("order_int_2"))[0]).toMatchObject({ gift_card_id: null, last_error: null, attempts: 3 })
      })

      it("two issues at once for one paid row: exactly one card, the other gets null", async () => {
        await service.recordGiftCardPurchase({ ...RECORD, order_id: "order_int_3" })
        const [row] = await purchaseRows("order_int_3")
        await service.stepGiftCardPurchase({ id: row.id, from: "placed", to: "paid" })
        const now = new Date()
        const results = await Promise.all([
          service.issueGiftCardForPurchase({ id: row.id, now }),
          service.issueGiftCardForPurchase({ id: row.id, now }),
        ])
        const issued = results.filter(Boolean)
        expect(issued).toHaveLength(1)
        expect(results.filter((result) => result === null)).toHaveLength(1)
        const cards = (await knex().raw(`select * from gift_card where order_id = ?`, ["order_int_3"])).rows
        expect(cards).toHaveLength(1)
        expect(cards[0]).toMatchObject({
          id: issued[0]!.gift_card_id,
          source: "sale",
          initial_amount: 10_000,
          balance: 10_000,
          status: "active",
          recipient_email: "cimzett@example.test",
          note: "Webshop #701",
        })
        expect(new Date(cards[0].expires_at)).toEqual(RECORD.expires_at)
        const ledger = (await knex().raw(`select * from gift_card_transaction where gift_card_id = ?`, [cards[0].id])).rows
        expect(ledger).toEqual([expect.objectContaining({ kind: "issue", amount: 10_000, balance_after: 10_000, reference: "order_int_3" })])
        expect((await purchaseRows("order_int_3"))[0]).toMatchObject({ state: "issuing", gift_card_id: cards[0].id })
        // the code mailed is the card's: its hash finds it
        const found = await service.retrieveGiftCardByCode(issued[0]!.code)
        expect(found?.id).toBe(cards[0].id)
        // not from issuing again
        expect(await service.issueGiftCardForPurchase({ id: row.id, now })).toBeNull()
      })

      it("the job's open() filter: placed, paid, issuing, and sent rows with a buyer mail left", async () => {
        const ids: Record<string, string> = {}
        for (const [key, toSelf] of [["a", false], ["b", false], ["c", true], ["d", false]] as const) {
          await service.recordGiftCardPurchase({ ...RECORD, order_id: `order_open_${key}`, to_self: toSelf, recipient_email: toSelf ? null : RECORD.recipient_email })
          ids[key] = (await purchaseRows(`order_open_${key}`))[0].id
        }
        const at = new Date()
        // a: sent, both buyer mails out -> not open; b: sent, notice not out -> open; c: to self, confirmed -> not open; d: placed -> open
        for (const key of ["a", "b", "c"]) {
          await service.stepGiftCardPurchase({ id: ids[key]!, from: "placed", to: "sent", patch: { confirmed_at: at, notified_at: key === "a" ? at : null } })
        }
        const open = await service.listGiftCardPurchases({
          order_id: Object.keys(ids).map((key) => `order_open_${key}`),
          ...GIFT_CARD_OPEN_FILTER,
        } as never)
        expect(open.map((row: any) => row.order_id).sort()).toEqual(["order_open_b", "order_open_d"])
      })
    })
  },
})
