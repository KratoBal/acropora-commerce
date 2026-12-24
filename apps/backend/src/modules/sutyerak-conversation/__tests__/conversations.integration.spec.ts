import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { SUTYERAK_CONVERSATION_MODULE } from ".."
import {
  CONVERSATIONS_SHOWN,
  conversationsOf,
  emptyConversations,
  saveTurn,
  turnsOf,
} from "../../../workflows/utils/sutyerak/conversations"
import SutyerakConversation from "../models/sutyerak-conversation"
import SutyerakConversationModuleService from "../service"

jest.setTimeout(120_000)

/*
  THE STORED CONVERSATIONS, on a real Postgres (card 99a83bee). TEST_TYPE=integration:modules with DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI does not run it. The
  `customer` table is stood in with the columns the statements read.

  WHAT TURNS IT RED: a customer reading or continuing another one's conversation; words of a deleted account left, or written after its deletion; a lost turn; the count
  gone with the words.
*/
moduleIntegrationTestRunner<SutyerakConversationModuleService>({
  moduleName: SUTYERAK_CONVERSATION_MODULE,
  resolve: "./src/modules/sutyerak-conversation",
  pathToMigrations: "./src/modules/sutyerak-conversation/migrations",
  moduleModels: [SutyerakConversation],
  testSuite: ({ MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const customers = async () => {
      await knex().raw(`create table if not exists customer (id text primary key, deleted_at timestamptz)`)
      await knex().raw(`insert into customer (id) values ('cus_1'), ('cus_2') on conflict (id) do update set deleted_at = null`)
    }
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 24, 16, minute))
    const turn = (question: string) => ({ question, answer: `${question} válasza` })

    describe("the stored conversations", () => {
      it("keeps the turns in order, under the first question, for their own customer only", async () => {
        await customers()
        const id = (await saveTurn(knex(), "cus_1", undefined, turn("Mennyi az AMIN? 'idézve' ?"), at(0)))!
        expect(id).toMatch(/^sutcon_/)
        expect(await saveTurn(knex(), "cus_1", id, turn("És a 250-es?"), at(1))).toBe(id)
        expect(await turnsOf(knex(), "cus_1", id)).toEqual([
          { ...turn("Mennyi az AMIN? 'idézve' ?"), at: at(0).toISOString() },
          { ...turn("És a 250-es?"), at: at(1).toISOString() },
        ])

        // another customer neither reads it nor goes on with it: their question opens their own
        expect(await turnsOf(knex(), "cus_2", id)).toBeNull()
        const other = await saveTurn(knex(), "cus_2", id, turn("Szia"), at(2))
        expect(other).not.toBe(id)
        expect(await turnsOf(knex(), "cus_1", id)).toHaveLength(2)
        expect((await conversationsOf(knex(), "cus_2")).map((row) => row.id)).toEqual([other])
      })

      it("lists the newest first, by the last question, and not more than the window shows", async () => {
        await customers()
        const first = (await saveTurn(knex(), "cus_1", undefined, turn("első"), at(0)))!
        for (let n = 1; n <= CONVERSATIONS_SHOWN; n++) await saveTurn(knex(), "cus_1", undefined, turn(`${n}.`), at(n))
        expect((await conversationsOf(knex(), "cus_1")).map((row) => row.id)).not.toContain(first)
        await saveTurn(knex(), "cus_1", first, turn("folytatás"), at(50))
        const list = await conversationsOf(knex(), "cus_1")
        expect(list).toHaveLength(CONVERSATIONS_SHOWN)
        expect(list[0]).toMatchObject({ id: first, title: "első" })
        expect(new Date(list[0]!.last_at)).toEqual(at(50))
      })

      it("a deleted account: the words go, the count stays, and no late answer is written", async () => {
        await customers()
        const id = (await saveTurn(knex(), "cus_1", undefined, turn("titkos"), at(0)))!
        await saveTurn(knex(), "cus_1", id, turn("még titkosabb"), at(1))
        const kept = await saveTurn(knex(), "cus_2", undefined, turn("marad"), at(1))

        await knex().raw(`update customer set deleted_at = now() where id = 'cus_1'`)
        expect(await emptyConversations(knex(), "cus_1")).toBe(1)
        expect(await saveTurn(knex(), "cus_1", id, turn("késői"), at(2))).toBeNull()
        expect(await saveTurn(knex(), "cus_1", undefined, turn("késői"), at(2))).toBeNull()

        const rows = (await knex().raw(`select id, title, turns, questions from sutyerak_conversation order by title`)).rows
        expect(rows).toEqual([
          { id, title: "", turns: [], questions: 2 },
          expect.objectContaining({ id: kept, title: "marad" }),
        ])
        expect(await emptyConversations(knex(), "cus_1")).toBe(0)
        expect(await conversationsOf(knex(), "cus_1")).toEqual([])
        expect(await turnsOf(knex(), "cus_1", id)).toBeNull()
      })

      it("a write that is under way holds the deletion back, so its words are emptied too", async () => {
        await customers()
        const writing = await knex().transaction()
        const id = await saveTurn(writing, "cus_1", undefined, turn("épp most"), at(0))
        let deleted = false
        const deletion = knex()
          .raw(`update customer set deleted_at = now() where id = 'cus_1'`)
          .then(() => (deleted = true))
        await new Promise((resolve) => setTimeout(resolve, 300))
        expect(deleted).toBe(false)
        await writing.commit()
        await deletion
        expect(await emptyConversations(knex(), "cus_1")).toBe(1)
        expect(await turnsOf(knex(), "cus_1", id!)).toBeNull()
      })
    })
  },
})
