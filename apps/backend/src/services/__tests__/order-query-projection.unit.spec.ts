import { projectOrderQueryRows } from "../order-query-projection"

const order = (id: string, customer_id: string | null) => ({
  id,
  customer_id,
  display_id: 1,
  created_at: new Date("2026-09-03T10:00:00Z"),
  total: 1_000,
  email: "customer@example.com",
})

describe("order query projection", () => {
  it("derives customer signals from the batched other-order dataset", () => {
    const rows = projectOrderQueryRows({
      pageOrders: [order("order_current", "customer_1")],
      customerOrders: [
        order("order_current", "customer_1"),
        order("order_failed", "customer_1"),
        order("order_open", "customer_1"),
      ],
      statuses: [
        { order_id: "order_current", status: "stocking" },
        { order_id: "order_failed", status: "closed_unsuccessfully" },
        { order_id: "order_open", status: "out_for_delivery" },
      ],
      history: [
        {
          order_id: "order_current",
          to_status: "stocking",
          created_at: new Date("2026-09-03T11:00:00Z"),
        },
      ],
    })

    expect(rows[0].business_status).toEqual({
      code: "stocking",
      label: "Készletezés alatt",
      changed_at: new Date("2026-09-03T11:00:00Z"),
    })
    expect(rows[0].customer_signals).toEqual({
      is_new_customer: false,
      unsuccessful_closed_order_count: 1,
      has_other_open_order: true,
      purchased_without_registration: false,
    })
  })

  it("an order cancelled in Medusa is not the customer's other open order, whatever its business status", () => {
    const signals = (other: { status?: string }, business: "pending_processing" | "closed_unsuccessfully" | null) =>
      projectOrderQueryRows({
        pageOrders: [order("order_current", "customer_1")],
        customerOrders: [order("order_current", "customer_1"), { ...order("order_other", "customer_1"), ...other }],
        statuses: business ? [{ order_id: "order_other", status: business }] : [],
        history: [],
      })[0].customer_signals
    expect(signals({ status: "canceled" }, "pending_processing").has_other_open_order).toBe(false)
    expect(signals({ status: "canceled" }, null).has_other_open_order).toBe(false)
    expect(signals({ status: "pending" }, "pending_processing").has_other_open_order).toBe(true)
    // the count of unsuccessful closes reads the business status only
    expect(signals({ status: "canceled" }, "pending_processing").unsuccessful_closed_order_count).toBe(0)
    expect(signals({ status: "canceled" }, "closed_unsuccessfully").unsuccessful_closed_order_count).toBe(1)
  })

  it("marks a guest purchase without inventing customer-wide signals", () => {
    const rows = projectOrderQueryRows({
      pageOrders: [order("order_guest", null)],
      customerOrders: [],
      statuses: [],
      history: [],
    })

    expect(rows[0].customer_signals).toEqual({
      is_new_customer: false,
      unsuccessful_closed_order_count: 0,
      has_other_open_order: false,
      purchased_without_registration: true,
    })
  })

  /**
   * THE OS LIST'S FIELDS. What must fail: the name or phone not taken from the
   * shipping address first (the billing one is the fallback), a GLS point
   * missed because only Foxpost is read, the payment's captured part lost,
   * or the mixed cart's pair not named from the order's metadata.
   */
  it("gives the OS list the buyer, the pickup point, the payment and the mixed cart's pair", () => {
    const [shipped, guest] = projectOrderQueryRows({
      pageOrders: [
        {
          ...order("order_ship", "customer_1"),
          currency_code: "huf",
          metadata: { acropora_pickup_order_id: "order_pick" },
          shipping_address: { first_name: "Emese", last_name: " Nagy ", phone: "+36 30 555 0137" },
          billing_address: { first_name: "Név", last_name: "Számlázó", phone: "+36 1 000 0000" },
          shipping_methods: [
            {
              name: "GLS csomagpont",
              shipping_option_id: "so_gls_point",
              data: { gls_pickup_point: { id: "HU-123", name: "GLS Mammut", type: "parcel-shop" } },
            },
          ],
          payment_collections: [
            {
              status: "authorized",
              amount: 26390,
              captured_amount: 0,
              refunded_amount: 0,
              payments: [
                { provider_id: "pp_stripe_stripe", amount: 26390, created_at: "2026-10-05T08:00:00.000Z", captures: [] },
              ],
            },
          ],
        },
        {
          ...order("order_pick", null),
          metadata: { acropora_parent_order_id: "order_ship" },
          shipping_address: null,
          billing_address: { first_name: "Vendég", last_name: null, phone: null },
        },
      ],
      customerOrders: [],
      statuses: [],
      history: [],
    })

    expect({
      currency_code: shipped.currency_code,
      customer_name: shipped.customer_name,
      phone: shipped.phone,
      shipping_option_id: shipped.shipping_option_id,
      pickup_point: shipped.pickup_point,
      payment: shipped.payment,
      related_order: shipped.related_order,
    }).toEqual({
      currency_code: "huf",
      customer_name: "Nagy Emese",
      phone: "+36 30 555 0137",
      shipping_option_id: "so_gls_point",
      pickup_point: { id: "HU-123", name: "GLS Mammut", type: "parcel-shop" },
      payment: {
        provider_id: "pp_stripe_stripe",
        status: "authorized",
        amount: 26390,
        captured_amount: 0,
        refunded_amount: 0,
        hold_expires_at: "2026-10-12T08:00:00.000Z",
      },
      related_order: { id: "order_pick", role: "pickup" },
    })
    // an order without a shipping method (the pair of a mixed cart here) has no option id: null, not undefined
    expect(guest.shipping_option_id).toBeNull()
    expect([guest.customer_name, guest.phone, guest.payment, guest.related_order]).toEqual([
      "Vendég",
      null,
      null,
      { id: "order_ship", role: "parent" },
    ])
  })

  /**
   * THE LIST'S HOLD EXPIRY (nautilus 26484: the OS list reads it, does not
   * count it). What must fail: an expiry shown for a released, a captured or a
   * cash order; the expiry not 7 days after the authorization; a later live
   * payment's hold read from an earlier, canceled one.
   */
  /*
    A PENDING PAYMENT (measured on stage, 2026-10-06): cash on delivery and
    bank transfer leave only a session in pending_authorization, and no
    payment record. WHAT TURNS RED: the list shows such an order with no
    payment method; a canceled or failed session is taken for the payer; the
    session overrides a recorded payment.
  */
  it("names the provider of an order paid later from its session", () => {
    const rowWith = (collection: Record<string, unknown>) =>
      projectOrderQueryRows({
        pageOrders: [
          {
            ...order("order_cod", null),
            payment_collections: [{ status: "not_paid", amount: 1000, payments: [], ...collection }],
          },
        ] as never,
        customerOrders: [],
        statuses: [],
        history: [],
      })[0]

    const cod = rowWith({
      payment_sessions: [{ provider_id: "pp_acropora_cod", status: "pending_authorization" }],
    })
    expect(cod.payment?.provider_id).toBe("pp_acropora_cod")
    expect(cod.payment_method).toBe("pp_acropora_cod")

    const retried = rowWith({
      payment_sessions: [
        { provider_id: "pp_stripe_stripe", status: "canceled" },
        { provider_id: "pp_acropora_transfer", status: "error" },
        { provider_id: "pp_acropora_transfer", status: "pending_authorization" },
      ],
    })
    expect(retried.payment?.provider_id).toBe("pp_acropora_transfer")

    expect(
      rowWith({ payment_sessions: [{ provider_id: "pp_stripe_stripe", status: "canceled" }] }).payment
        ?.provider_id
    ).toBeNull()

    const recorded = rowWith({
      payments: [{ provider_id: "pp_stripe_stripe", amount: 1000, captures: [] }],
      payment_sessions: [{ provider_id: "pp_acropora_cod", status: "pending_authorization" }],
    })
    expect(recorded.payment?.provider_id).toBe("pp_stripe_stripe")
    expect(recorded.payment_method).toBe("pp_stripe_stripe")
  })

  it("an order switched to bank transfer reads its open transfer collection, not the canceled one before it (card d31a66a3)", () => {
    const rows = (collections: Record<string, unknown>[]) =>
      projectOrderQueryRows({
        pageOrders: [{ ...order("order_switched", null), payment_collections: collections }] as never,
        customerOrders: [],
        statuses: [],
        history: [],
      })[0]
    const switched = rows([
      { status: "canceled", amount: 1590, payments: [], payment_sessions: [{ provider_id: "pp_acropora_cod", status: "pending_authorization" }] },
      { status: "not_paid", amount: 1000, payments: [], payment_sessions: [{ provider_id: "pp_acropora_transfer", status: "pending_authorization" }] },
    ])
    expect(switched.payment?.provider_id).toBe("pp_acropora_transfer")
    expect(switched.payment?.amount).toBe(1000)
    expect(switched.payment_method).toBe("pp_acropora_transfer")
    // every collection canceled (a released card hold): the first, as before
    const released = rows([
      { status: "canceled", amount: 1000, payments: [{ provider_id: "pp_stripe_stripe", amount: 1000, captures: [], canceled_at: "x" }], payment_sessions: [] },
    ])
    expect(released.payment_method).toBe("pp_stripe_stripe")
    // a canceled switched order: every collection canceled, the money came in on the transfer one (card 75f31f5b)
    const paidThenCanceled = rows([
      { status: "canceled", amount: 16500, captured_amount: 0, payments: [], payment_sessions: [{ provider_id: "pp_acropora_cod", status: "canceled" }] },
      {
        status: "canceled",
        amount: 16500,
        captured_amount: 16500,
        refunded_amount: 16500,
        payments: [{ provider_id: "pp_acropora_transfer", amount: 16500, captures: [{ amount: 16500 }] }],
        payment_sessions: [],
      },
    ])
    expect(paidThenCanceled.payment?.provider_id).toBe("pp_acropora_transfer")
    expect(paidThenCanceled.payment_method).toBe("pp_acropora_transfer")
  })

  // card 3aa69811: the list has to say which canceled orders still owe a transfer back
  it("marks a canceled order whose transfer came in as due, and as sent once a person recorded it", () => {
    const rowOf = (over: Record<string, unknown>, payment: Record<string, unknown> = {}) =>
      projectOrderQueryRows({
        pageOrders: [
          {
            ...order("order_refund", null),
            status: "canceled",
            payment_collections: [
              {
                status: "canceled",
                captured_amount: 16500,
                payments: [{ provider_id: "pp_acropora_transfer", amount: 16500, captures: [{ amount: 16500 }], refunds: [], ...payment }],
              },
            ],
            ...over,
          },
        ] as never,
        customerOrders: [],
        statuses: [],
        history: [],
      })[0]
    expect(rowOf({})).toMatchObject({ transfer_refund: "due", transfer_refund_amount: 16500 })
    const record = { amount: 16500, refunded_on: "2026-12-25", by: "x", by_user_id: "u", at: "2026-12-25T10:00:00Z" }
    // once sent, the amount is the record's, whatever the payments say
    expect(rowOf({ metadata: { acropora_transfer_refund: { ...record, amount: 16000 } } })).toMatchObject({
      transfer_refund: "sent",
      transfer_refund_amount: 16000,
    })
    // part had gone back by hand before the cancellation: the rest is owed
    expect(
      rowOf({ metadata: { acropora_cancel_refunds_noted: true } }, { refunds: [{ amount: 500, note: null }] }).transfer_refund_amount
    ).toBe(16000)
    // an open order, a card payment, and a transfer that had all gone back before the cancellation owe nothing
    expect(rowOf({ status: "pending" }).transfer_refund).toBeUndefined()
    expect(rowOf({ status: "pending" }).transfer_refund_amount).toBeUndefined()
    expect(rowOf({}, { provider_id: "pp_stripe_stripe" }).transfer_refund).toBeUndefined()
    expect(
      rowOf({ metadata: { acropora_cancel_refunds_noted: true } }, { refunds: [{ amount: 16500, note: null }] }).transfer_refund
    ).toBeUndefined()
  })

  // card 33b57a00: the parcel came back, Medusa cannot cancel the order, the money is still owed
  it("marks a transfer order closed as unsuccessful without a cancellation, and no other open one", () => {
    const rowOf = (business: string) =>
      projectOrderQueryRows({
        pageOrders: [
          {
            ...order("order_back", null),
            status: "pending",
            payment_collections: [
              {
                status: "completed",
                captured_amount: 16500,
                payments: [{ provider_id: "pp_acropora_transfer", amount: 16500, captures: [{ amount: 16500 }], refunds: [] }],
              },
            ],
          },
        ] as never,
        customerOrders: [],
        statuses: [{ order_id: "order_back", status: business }] as never,
        history: [],
      })[0]
    expect(rowOf("closed_unsuccessfully")).toMatchObject({ transfer_refund: "due", transfer_refund_amount: 16500 })
    expect(rowOf("out_for_delivery").transfer_refund).toBeUndefined()
  })

  it("gives hold_expires_at only for a live, uncaptured card hold", () => {
    const withPayments = (payments: Record<string, unknown>[], metadata: Record<string, unknown> | null = null) =>
      projectOrderQueryRows({
        pageOrders: [
          {
            ...order("order_1", null),
            metadata,
            payment_collections: [{ status: "authorized", amount: 1000, payments: payments as never }],
          },
        ],
        customerOrders: [],
        statuses: [],
        history: [],
      })[0].payment?.hold_expires_at
    const card = { provider_id: "pp_stripe_stripe", amount: 1000, created_at: "2026-10-05T08:00:00.000Z", captures: [] }

    expect(withPayments([card])).toBe("2026-10-12T08:00:00.000Z")
    expect(
      withPayments([
        { ...card, created_at: "2026-10-01T08:00:00.000Z", canceled_at: "2026-10-02T08:00:00.000Z" },
        card,
      ])
    ).toBe("2026-10-12T08:00:00.000Z")
    expect(withPayments([{ ...card, captures: [{ amount: 900 }] }])).toBeNull()
    expect(withPayments([{ ...card, provider_id: "pp_system_default" }])).toBeNull()
    expect(withPayments([card], { acropora_payment: { state: "awaiting_payment" } })).toBeNull()
  })

  /*
    THE POINT'S KIND FOR THE OS LIST (nautilus 26535): GLS ParcelShop or
    automata from the stored `type`; a Foxpost point has none, even if its
    data carried one.
  */
  it("gives a GLS point's kind, and none for Foxpost", () => {
    const row = (data: Record<string, unknown>) =>
      projectOrderQueryRows({
        pageOrders: [{ ...order("o", null), shipping_methods: [{ name: "x", data }] }],
        customerOrders: [],
        statuses: [],
        history: [],
      })[0].pickup_point
    expect(row({ gls_pickup_point: { id: "L1", name: "GLS Automata", type: "parcel-locker" } })).toEqual({
      id: "L1",
      name: "GLS Automata",
      type: "parcel-locker",
    })
    expect(row({ foxpost_pickup_point: { id: "F1", name: "Foxpost", type: "APM" } })?.type).toBeNull()
    expect(row({ gls_pickup_point: { id: "S1", name: "Régi mentés" } })?.type).toBeNull()
  })
})

describe("order query projection, a cancelled order", () => {
  it("marks only the cancelled one", () => {
    const rows = projectOrderQueryRows({
      pageOrders: [
        { ...order("order_gone", null), status: "canceled" },
        { ...order("order_live", null), status: "pending" },
      ],
      customerOrders: [],
      statuses: [],
      history: [],
    })

    expect(rows[0].status).toBe("canceled")
    expect(rows[1]).not.toHaveProperty("status")
  })
})

describe("order query projection, credits", () => {
  const rowOf = (credit_lines: unknown[]) =>
    projectOrderQueryRows({
      pageOrders: [{ ...order("order_gift", null), total: 0, credit_lines } as never],
      customerOrders: [],
      statuses: [],
      history: [],
    })[0]

  it("says what a gift card and points paid, by kind, and nothing when there is none", () => {
    const row = rowOf([
      { id: "c1", amount: 10_000, reference: "gift_card" },
      { id: "c2", amount: "700", reference: "gift_card" },
      { id: "c3", amount: 300, reference: "loyalty_points" },
      { id: "c4", amount: 999, reference: "something_else" },
    ])
    expect([row.gift_card_total, row.loyalty_total]).toEqual([10_700, 300])
    expect(rowOf([])).not.toHaveProperty("gift_card_total")
    expect(rowOf([])).not.toHaveProperty("loyalty_total")
  })
})
