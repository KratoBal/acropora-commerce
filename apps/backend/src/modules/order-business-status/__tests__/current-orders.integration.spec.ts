import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"

import { ORDER_BUSINESS_STATUS_MODULE } from ".."
import { currentOrderIds } from "../../../services/order-current-ids"
import { handedOverOrders } from "../../../services/order-handed-over"
import OrderBusinessStatusModel from "../models/order-business-status"
import OrderBusinessStatusHistory from "../models/order-business-status-history"
import OrderBusinessStatusModuleService from "../service"

jest.setTimeout(120_000)

/*
  THE ORDERS THAT STILL NEED SOMEBODY, ON A REAL POSTGRES (card 5f3248f4). `pnpm run test:integration:db`. The status table is the module's
  own; Medusa's four tables are made here with the columns the statement reads (names and types checked against its migrations, 2.24.2).

  WHAT TURNS THIS RED: an open order left out, one without a status row too; a closed or canceled one given; a called-off order that owes a
  transfer left out, or given after somebody recorded sending it; a deleted row counted; the count being the page's; two pages overlapping.
  Of the ones handed over: any other status given, a canceled or deleted one given (the order or its status row), or a wrong count or order.
*/
const MEDUSA = `
  create table if not exists "order" (id text primary key, status text not null default 'pending', metadata jsonb, created_at timestamptz not null, deleted_at timestamptz);
  create table if not exists order_payment_collection (order_id varchar not null, payment_collection_id varchar not null, deleted_at timestamptz);
  create table if not exists payment (id text primary key, payment_collection_id text not null, provider_id text not null, deleted_at timestamptz);
  create table if not exists capture (id text primary key, payment_id text not null, deleted_at timestamptz);
  truncate "order", order_payment_collection, payment, capture;`

type Made = {
  business?: string
  status?: string
  metadata?: object
  deleted?: boolean
  /** The payment's provider; captured unless said otherwise. */
  paid?: string
  captured?: boolean
}
const TRANSFER = "pp_acropora_transfer"
const SENT = { acropora_transfer_refund: { amount: 5000, refunded_on: "2026-12-25", by: "Luca", by_user_id: "u", at: "x" } }

moduleIntegrationTestRunner<OrderBusinessStatusModuleService>({
  moduleName: ORDER_BUSINESS_STATUS_MODULE,
  resolve: "./src/modules/order-business-status",
  pathToMigrations: "./src/modules/order-business-status/migrations",
  moduleModels: [OrderBusinessStatusModel, OrderBusinessStatusHistory],
  testSuite: ({ MikroOrmWrapper }) => {
    const knex = () => (MikroOrmWrapper.getManager() as any).getKnex()
    beforeEach(async () => void (await knex().raw(MEDUSA)))

    /** Made in this order, a minute apart: the last one is the newest. */
    const make = async (orders: Record<string, Made>) => {
      for (const [index, [id, made]] of Object.entries(orders).entries()) {
        const at = new Date(Date.UTC(2026, 11, 1, 0, index))
        await knex()("order").insert({
          id,
          status: made.status ?? "pending",
          metadata: made.metadata ? JSON.stringify(made.metadata) : null,
          created_at: at,
          deleted_at: made.deleted ? at : null,
        })
        if (made.business) await knex()("order_business_status").insert({ id: `s_${id}`, order_id: id, status: made.business })
        if (!made.paid) continue
        await knex()("order_payment_collection").insert({ order_id: id, payment_collection_id: `pc_${id}` })
        await knex()("payment").insert({ id: `p_${id}`, payment_collection_id: `pc_${id}`, provider_id: made.paid })
        // two captures of one payment are still one order
        if (made.captured !== false) await knex()("capture").insert([{ id: `c_${id}`, payment_id: `p_${id}` }, { id: `d_${id}`, payment_id: `p_${id}` }])
      }
    }
    const scope = { resolve: (key: string) => (key === ContainerRegistrationKeys.PG_CONNECTION ? knex() : null) } as never
    const read = (limit = 100, offset = 0) => currentOrderIds(scope, { limit, offset })

    describe("the orders that still need somebody", () => {
      it("every open status and the order without one, newest first; no closed, canceled or deleted one", async () => {
        await make({
          pending: { business: "pending_processing" },
          confirmed: { business: "confirmed" },
          stocking: { business: "stocking" },
          delivery: { business: "out_for_delivery" },
          pickup: { business: "ready_for_pickup" },
          no_status: {},
          closed: { business: "closed" },
          unsuccessful: { business: "closed_unsuccessfully" },
          canceled: { business: "confirmed", status: "canceled" },
          canceled_no_status: { status: "canceled" },
          deleted: { business: "confirmed", deleted: true },
        })
        expect(await read()).toEqual({ ids: ["no_status", "pickup", "delivery", "stocking", "confirmed", "pending"], count: 6 })
      })

      it("a called-off order whose transfer came in, until somebody records sending it back", async () => {
        await make({
          canceled: { status: "canceled", business: "confirmed", paid: TRANSFER },
          returned: { business: "closed_unsuccessfully", paid: TRANSFER },
          other_note: { status: "canceled", paid: TRANSFER, metadata: { note: "x" } },
          sent: { status: "canceled", paid: TRANSFER, metadata: SENT },
          never_paid: { status: "canceled", paid: TRANSFER, captured: false },
          card: { status: "canceled", paid: "pp_stripe_stripe" },
          // closed in order: nothing goes back
          closed: { business: "closed", paid: TRANSFER },
        })
        expect(await read()).toEqual({ ids: ["other_note", "returned", "canceled"], count: 3 })
      })

      it("pages without a gap or an overlap, and the count is of all of them", async () => {
        await make(Object.fromEntries(Array.from({ length: 5 }, (_, index) => [`o${index}`, { business: "confirmed" }])))
        expect([await read(2, 0), await read(2, 2), await read(2, 4), await read(2, 6)]).toEqual([
          { ids: ["o4", "o3"], count: 5 },
          { ids: ["o2", "o1"], count: 5 },
          { ids: ["o0"], count: 5 },
          { ids: [], count: 5 },
        ])
      })
    })

    it("the orders handed over: on the way or closed, newest first, paged; not the ones waiting, called off, come back or deleted", async () => {
      await make({
        pickup: { business: "ready_for_pickup" },
        closed_first: { business: "closed" },
        confirmed: { business: "confirmed" },
        delivery: { business: "out_for_delivery" },
        unsuccessful: { business: "closed_unsuccessfully" },
        canceled_after: { business: "closed", status: "canceled" },
        deleted: { business: "closed", deleted: true },
        no_status: {},
        withdrawn_row: { business: "closed" },
        closed_last: { business: "closed" },
      })
      await knex()("order_business_status").where({ order_id: "withdrawn_row" }).update({ deleted_at: new Date() })
      expect(await handedOverOrders(scope, { limit: 2, offset: 0 })).toEqual({
        orders: [{ id: "closed_last", status: "closed" }, { id: "delivery", status: "out_for_delivery" }],
        count: 3,
      })
      expect(await handedOverOrders(scope, { limit: 2, offset: 2 })).toEqual({ orders: [{ id: "closed_first", status: "closed" }], count: 3 })
    })
  },
})
