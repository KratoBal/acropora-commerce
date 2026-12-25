import { storeCustomerRoutesMiddlewares } from "@medusajs/medusa/api/store/customers/middlewares"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../../../../../modules/gift-card"
import { ORDER_BUSINESS_STATUS_MODULE } from "../../../../../../modules/order-business-status"
import { GET as getOne } from "../[order_id]/route"
import { GET as getList } from "../route"

/**
 * A CUSTOMER SEES ONLY THEIR OWN ORDERS' BUSINESS STATUS.
 *
 * The order lookup is faked the way the database answers it: filtered by the
 * customer id the SESSION carries. Customer A owns ord_a; customer B owns
 * ord_b. What must fail if the ownership filter were lost: A asking for
 * ord_b gets 404, and the business status module is never even asked.
 */

const ORDERS: Record<string, string> = { ord_a: "cus_a", ord_b: "cus_b", ord_c: "cus_c" }

/**
 * The orders as the payment kind reads them (commerce #891, #894): ord_a a card order whose hold was released (no link yet),
 * ord_b a plain card order. Asked by id, after the ownership filter.
 */
const PAYMENT: Record<string, Record<string, unknown>> = {
  ord_a: {
    status: "pending",
    metadata: { acropora_payment: { state: "awaiting_payment", kind: "release" } },
    payment_collections: [{ payments: [], payment_sessions: [{ provider_id: "pp_stripe_stripe" }] }],
  },
  ord_b: {
    status: "pending",
    credit_lines: [
      { id: "cl_1", reference: "gift_card", amount: 8000 },
      { id: "cl_2", reference: "gift_card", amount: -1000 },
      { id: "cl_3", reference: "loyalty_points", amount: 500 },
      { id: "cl_4", reference: "payment_collection", amount: 9999 },
    ],
    metadata: null,
    payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe", canceled_at: null }], payment_sessions: [] }],
  },
  // a cancelled order, 3000 by gift card (back on it) and 5000 by bank card (not refunded yet)
  ord_c: {
    status: "canceled",
    metadata: null,
    credit_lines: [
      { id: "cl_5", reference: "gift_card", reference_id: "gc_1", amount: 3000, metadata: { cart_id: "cart_1" } },
    ],
    payment_collections: [
      {
        payments: [{ provider_id: "pp_stripe_stripe", canceled_at: null, captures: [{ amount: 5000 }], refunds: [] }],
        payment_sessions: [],
      },
    ],
  },
}

function request(customerId: string | undefined, orderId?: string) {
  const asked: string[] = []
  const graphFilters: unknown[] = []
  const graphFields: string[] = []
  const at = new Date("2026-09-29T10:00:00.000Z")
  const statuses = [
    { order_id: "ord_a", status: "confirmed", updated_at: at },
    { order_id: "ord_b", status: "stocking", updated_at: at },
    { order_id: "ord_c", status: "closed_unsuccessfully", updated_at: at },
  ]
  const req = {
    auth_context: customerId ? { actor_id: customerId } : undefined,
    params: orderId ? { order_id: orderId } : {},
    scope: {
      resolve: (key: string) => {
        if (key === ContainerRegistrationKeys.QUERY)
          return {
            graph: async ({
              fields,
              filters,
            }: {
              fields: string[]
              filters: { customer_id?: string; id?: string | string[] }
            }) => {
              graphFilters.push(filters)
              graphFields.push(...fields)
              // the payment kind's read: by the own ids the ownership filter already gave
              if (Array.isArray(filters.id))
                return {
                  data: filters.id
                    .filter((id) => PAYMENT[id])
                    .map((id) => ({ id, ...PAYMENT[id] })),
                }
              return {
                data: Object.entries(ORDERS)
                  .filter(
                    ([id, owner]) =>
                      owner === filters.customer_id &&
                      (!filters.id || filters.id === id),
                  )
                  .map(([id]) => ({ id })),
              }
            },
          }
        if (key === ORDER_BUSINESS_STATUS_MODULE)
          return {
            listOrderBusinessStatusModels: async ({
              order_id,
            }: {
              order_id: string[]
            }) => {
              asked.push(...order_id)
              return statuses.filter((row) => order_id.includes(row.order_id))
            },
            retrieveOrderBusinessStatusForOrder: async (id: string) => {
              asked.push(id)
              const status = statuses.find((row) => row.order_id === id)
              if (!status)
                throw new MedusaError(MedusaError.Types.NOT_FOUND, "none")
              return {
                status,
                history: [
                  {
                    from_status: null,
                    to_status: "pending_processing",
                    created_at: at,
                  },
                  {
                    from_status: "pending_processing",
                    to_status: status.status,
                    created_at: at,
                  },
                ],
              }
            },
          }
        if (key === GIFT_CARD_MODULE)
          return {
            listGiftCardTransactions: async () => [
              { gift_card_id: "gc_1", kind: "redeem", amount: -3000, reference: "cart_1" },
              { gift_card_id: "gc_1", kind: "refund", amount: 3000, reference: "cart_1" },
            ],
          }
        throw new Error(`unexpected resolve ${key}`)
      },
    },
  }
  const res = {
    body: undefined as unknown,
    json(body: unknown) {
      this.body = body
    },
  }
  return { req, res, asked, graphFilters, graphFields }
}

const run = async (
  route: typeof getOne,
  customerId: string | undefined,
  orderId?: string,
) => {
  const call = request(customerId, orderId)
  await route(call.req as never, call.res as never)
  return call
}

describe("GET /store/customers/me/order-business-statuses/:order_id", () => {
  it("returns the customer's own order's status and history, in the shop's words", async () => {
    const { res } = await run(getOne, "cus_a", "ord_a")
    expect(res.body).toEqual({
      business_status: {
        order_id: "ord_a",
        status: "confirmed",
        label: "Visszaigazolva",
        updated_at: "2026-09-29T10:00:00.000Z",
        payment_kind: "card_released",
        history: [
          {
            from_status: null,
            from_label: null,
            to_status: "pending_processing",
            to_label: "Feldolgozásra vár",
            created_at: "2026-09-29T10:00:00.000Z",
          },
          {
            from_status: "pending_processing",
            from_label: "Feldolgozásra vár",
            to_status: "confirmed",
            to_label: "Visszaigazolva",
            created_at: "2026-09-29T10:00:00.000Z",
          },
        ],
      },
    })
  })

  it("answers 404 for another customer's order, and never asks the status module", async () => {
    const call = request("cus_a", "ord_b")
    await expect(
      getOne(call.req as never, call.res as never),
    ).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
    expect(call.asked).toEqual([])
    // the ownership filter came from the session, not from the request
    expect(call.graphFilters).toEqual([{ customer_id: "cus_a", id: "ord_b" }])
  })

  it("answers 404 for an order that does not exist, the same as a foreign one", async () => {
    const call = request("cus_a", "ord_missing")
    await expect(
      getOne(call.req as never, call.res as never),
    ).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
  })

  it("answers null for an own order that has no business status yet", async () => {
    ORDERS.ord_new = "cus_a"
    try {
      const { res } = await run(getOne, "cus_a", "ord_new")
      expect(res.body).toEqual({ business_status: null })
    } finally {
      delete ORDERS.ord_new
    }
  })

  it("refuses without a signed-in customer", async () => {
    const call = request(undefined, "ord_a")
    await expect(
      getOne(call.req as never, call.res as never),
    ).rejects.toMatchObject({ type: MedusaError.Types.UNAUTHORIZED })
  })
})

describe("GET /store/customers/me/order-business-statuses", () => {
  it("lists only the customer's own orders", async () => {
    const { res, asked, graphFilters, graphFields } = await run(getList, "cus_b")
    // the fake returns what it holds whatever is asked: the real query returns the credit lines only when named
    expect(graphFields).toEqual(expect.arrayContaining(["credit_lines.amount", "credit_lines.reference"]))
    expect(res.body).toEqual({
      business_statuses: [
        {
          order_id: "ord_b",
          status: "stocking",
          label: "Készletezés alatt",
          updated_at: "2026-09-29T10:00:00.000Z",
          payment_kind: "card",
          // the list cannot read these from the order itself: net of the write-back, the payment line left out
          gift_card: 7000,
          points_credit: 500,
        },
      ],
    })
    expect(asked).toEqual(["ord_b"])
    // the payment kind reads only the ids the session's ownership filter gave, never another customer's order
    expect(graphFilters).toEqual([{ customer_id: "cus_b" }, { id: ["ord_b"] }])
  })
})

describe("a called-off order's refunds (card e909a98d)", () => {
  it("the list and the single order say the same parts, and the query names what the rule reads", async () => {
    const refunds = [
      { kind: "gift_card", amount: 3000, done: true },
      { kind: "card", amount: 5000, done: false },
    ]
    const list = await run(getList, "cus_c")
    expect(list.res.body).toMatchObject({ business_statuses: [{ order_id: "ord_c", refunds }] })
    expect((await run(getOne, "cus_c", "ord_c")).res.body).toMatchObject({ business_status: { refunds } })
    expect(list.graphFields).toEqual(
      expect.arrayContaining([
        "credit_lines.reference_id",
        "credit_lines.metadata",
        "payment_collections.payments.captures.amount",
        "payment_collections.payments.refunds.amount",
      ]),
    )
  })
})

describe("the customer session in front of these routes", () => {
  it("is required by Medusa's own middleware for every /store/customers/me* route", () => {
    // these routes rely on it instead of repeating it: if a Medusa upgrade
    // drops or narrows it, this turns red. Medusa 2.23 (Express 5) writes the
    // matcher as `me{*splat}`; it covers the same paths `me*` did
    const guard = storeCustomerRoutesMiddlewares.find(
      (route) =>
        route.matcher === "/store/customers/me{*splat}" &&
        route.method === "ALL",
    )
    expect(guard?.middlewares).toHaveLength(1)
    expect(String(guard?.middlewares?.[0])).toContain("authenticate")
  })
})
