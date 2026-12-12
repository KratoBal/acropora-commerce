import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { GIFT_CARD_MODULE } from ".."
import { Migration20261212230000 } from "../migrations/Migration20261212230000"
import GiftCard from "../models/gift-card"
import GiftCardDesign from "../models/gift-card-design"
import GiftCardPurchase from "../models/gift-card-purchase"
import GiftCardTransaction from "../models/gift-card-transaction"
import type GiftCardModuleService from "../service"

jest.setTimeout(120_000)

/*
  THE DESIGNS' RAW SQL ON A REAL POSTGRES (card fc2b3d19, S3), the schema from the migration files. TEST_TYPE=integration:modules with
  DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it.

  MI PIROSÍT: a részleges egyedi indexre épülő upsert nem fogadja el a predikátumot; egy kimaradt dizájn aktív marad vagy TÖRLŐDIK
  (egy megvett kártya a slugjára hivatkozik); egy visszatett dizájn inaktív marad vagy régi nevet visel; a sorrend nem a listáé; az
  üres lista nem inaktivál mindent; a migráció másodszor hibázik.
*/
const d = (slug: string, name = slug) => ({ slug, name_hu: `${name} hu`, name_en: `${name} en`, image_url: `/images/${slug}.png` })

moduleIntegrationTestRunner<GiftCardModuleService>({
  moduleName: GIFT_CARD_MODULE,
  resolve: "./src/modules/gift-card",
  pathToMigrations: "./src/modules/gift-card/migrations",
  moduleModels: [GiftCard, GiftCardTransaction, GiftCardPurchase, GiftCardDesign],
  testSuite: ({ service, MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const rows = async () =>
      (await knex().raw(`select slug, name_hu, sort, active, deleted_at from gift_card_design order by slug`)).rows
    const active = async () =>
      (await service.listGiftCardDesigns({ active: true }, { select: ["slug"], order: { sort: "ASC" } })).map((x) => x.slug)

    describe("the gift card designs on a real database", () => {
      it("the migration runs a second time without an error", async () => {
        const statements: string[] = []
        const again = Object.create(Migration20261212230000.prototype) as Migration20261212230000
        ;(again as any).addSql = (sql: string) => statements.push(sql)
        await again.up()
        for (const sql of statements) await knex().raw(sql)
      })

      it("the whole list: written in its order; one left out goes inactive, never deleted; put back, it is active with its new name", async () => {
        await service.replaceGiftCardDesigns([d("korall"), d("zatony"), d("unnepi")])
        expect(await active()).toEqual(["korall", "zatony", "unnepi"])

        await service.replaceGiftCardDesigns([d("unnepi"), d("korall")])
        expect(await active()).toEqual(["unnepi", "korall"])
        const afterDrop = await rows()
        expect(afterDrop).toHaveLength(3)
        expect(afterDrop.find((r: any) => r.slug === "zatony")).toMatchObject({ active: false, deleted_at: null })

        await service.replaceGiftCardDesigns([d("zatony", "Zátony 2"), d("korall")])
        expect(await active()).toEqual(["zatony", "korall"])
        expect((await rows()).find((r: any) => r.slug === "zatony")).toMatchObject({ active: true, name_hu: "Zátony 2 hu", sort: 0 })
        expect(await rows()).toHaveLength(3)
      })

      it("an empty list leaves no design on offer, and deletes none", async () => {
        await service.replaceGiftCardDesigns([d("a1"), d("a2")])
        await service.replaceGiftCardDesigns([])
        expect(await active()).toEqual([])
        expect((await rows()).map((r: any) => r.slug)).toEqual(expect.arrayContaining(["a1", "a2"]))
      })
    })
  },
})
