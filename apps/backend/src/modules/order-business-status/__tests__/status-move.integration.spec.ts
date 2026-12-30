import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { ORDER_BUSINESS_STATUS_MODULE } from ".."
import OrderBusinessStatusModel from "../models/order-business-status"
import OrderBusinessStatusHistory from "../models/order-business-status-history"
import OrderBusinessStatusModuleService from "../service"
import type { OrderBusinessStatus } from "../types"

jest.setTimeout(120_000)

/*
  THE ORDER'S MOVE ON A REAL POSTGRES (card 7b11a5c8). TEST_TYPE=integration:modules with DB_HOST/DB_PORT/DB_USERNAME/DB_PASSWORD; the CI
  does not run it.

  WHAT TURNS THIS RED: two moves that read the same status both going through (two history rows, so two letters); a status moved without its
  history row; a move that goes on though the status is no longer the one its check saw; a reopened order losing its past.
*/
moduleIntegrationTestRunner<OrderBusinessStatusModuleService>({
  moduleName: ORDER_BUSINESS_STATUS_MODULE,
  resolve: "./src/modules/order-business-status",
  pathToMigrations: "./src/modules/order-business-status/migrations",
  moduleModels: [OrderBusinessStatusModel, OrderBusinessStatusHistory],
  testSuite: ({ service, MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    const move = (to: OrderBusinessStatus, more: { source?: string; seen?: string | null } = {}) =>
      service.transitionOrderBusinessStatus({ order_id: "order_1", to, actor: "admin", source: "admin", ...more } as never)
    const placed = () =>
      service.transitionOrderBusinessStatus({ order_id: "order_1", to: "pending_processing", actor: "system", source: "order_created" })
    const stands = async () => {
      const { status, history } = await service.retrieveOrderBusinessStatusForOrder("order_1")
      return [status.status, history.map((row) => `${row.from_status} > ${row.to_status}`)]
    }
    const settled = (moves: Promise<unknown>[]) =>
      Promise.all(moves.map((one) => one.then(() => "moved", (error: { type?: string; message: string }) => `${error.type}: ${error.message}`)))

    /** Both moves read the status, then wait at the row until it is let go. */
    const atOnce = async (steps: OrderBusinessStatus[]) => {
      const holder = await knex().transaction()
      await holder.raw("select id from order_business_status where order_id = 'order_1' for update")
      const moves = settled(steps.map((to) => move(to)))
      for (let waiting = 0, tries = 0; waiting < steps.length; tries++) {
        if (tries > 200) throw new Error(`only ${waiting} of the moves wait at the row`)
        await new Promise((resolve) => setTimeout(resolve, 20))
        const { rows } = await knex().raw(
          "select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        )
        waiting = rows[0].n
      }
      await holder.commit()
      return moves
    }

    describe("the order's move on a real database", () => {
      it("two confirmations at once: one goes through, the other changes nothing and says why", async () => {
        await placed()
        const results = await atOnce(["confirmed", "confirmed"])
        expect(results.filter((result) => result === "moved")).toHaveLength(1)
        expect(results.find((result) => result !== "moved")).toMatch(/^conflict: A rendelés állapota közben megváltozott/)
        expect(await stands()).toEqual(["confirmed", ["null > pending_processing", "pending_processing > confirmed"]])
      })

      it("two different steps at once: only one of them counts", async () => {
        await placed()
        const results = await atOnce(["confirmed", "stocking"])
        expect(results.filter((result) => result === "moved")).toHaveLength(1)
        const [status, history] = await stands()
        expect(history).toEqual(["null > pending_processing", `pending_processing > ${status}`])
      })

      it("a move whose history row cannot be written does not move the order", async () => {
        await placed()
        await knex().raw("alter table order_business_status_history add constraint no_boom check (source <> 'boom')")
        await expect(move("confirmed", { source: "boom" })).rejects.toThrow()
        expect(await stands()).toEqual(["pending_processing", ["null > pending_processing"]])
      })

      it("answers the row as it stands after the move", async () => {
        await placed()
        const before = Date.now()
        const answered = (await move("confirmed", { seen: "pending_processing" })) as { id: string; status: string; updated_at: Date }
        const { status } = await service.retrieveOrderBusinessStatusForOrder("order_1")
        expect(answered).toMatchObject({ id: status.id, order_id: "order_1", status: "confirmed" })
        expect(answered.updated_at.getTime()).toBe(new Date(status.updated_at).getTime())
        expect(Math.abs(answered.updated_at.getTime() - before)).toBeLessThan(60_000)
      })

      it("refuses the move when the order no longer stands where its check saw it", async () => {
        await placed()
        await expect(move("stocking", { seen: "confirmed" })).rejects.toThrow(/közben megváltozott/)
        await expect(move("stocking", { seen: null })).rejects.toThrow(/közben megváltozott/)
        expect((await stands())[0]).toBe("pending_processing")
      })

      it("a reopened order never confirmed goes to Visszaigazolva; the next time to Készletezés alatt", async () => {
        await placed()
        // another order's confirmation is not this one's
        await service.transitionOrderBusinessStatus({ order_id: "order_2", to: "pending_processing", actor: "system", source: "order_created" })
        await service.transitionOrderBusinessStatus({ order_id: "order_2", to: "confirmed", actor: "admin", source: "admin" })
        await move("closed_unsuccessfully")
        await expect(move("stocking")).rejects.toThrow(/még nem volt visszaigazolva/)
        await move("confirmed")
        await move("closed_unsuccessfully")
        await expect(move("confirmed")).rejects.toThrow(/cannot transition to confirmed/)
        await move("stocking")
        expect((await stands())[0]).toBe("stocking")
      })
    })
  },
})
