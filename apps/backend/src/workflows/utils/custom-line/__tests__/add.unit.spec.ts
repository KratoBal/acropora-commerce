import { MedusaError } from "@medusajs/framework/utils"

import { addCustomLine, type CustomLineOperations, type CustomLineOrder, type CustomLinePayment, type CustomLineRequest } from "../add"

const REQUEST: CustomLineRequest = {
  request_id: "7f0b3b0e-1111-4222-8333-444455556666",
  title: "Egyedi állvány",
  quantity: 2,
  unit_price: 1000,
  expected_total: 10_000,
  actor: "usr_1",
}

const order = (over: Partial<CustomLineOrder> = {}): CustomLineOrder => ({
  id: "order_1",
  status: "pending",
  business_status: "confirmed",
  fulfillments: [],
  total: 10_000,
  credit_line_total: 0,
  items: [{ id: "item_1", quantity: 1, unit_price: 10_000, metadata: null, vat_rate: 27 }],
  ...over,
})

/** A fake shop: `add` runs the check and then puts the line on the order; the lock runs the jobs one after another. */
const shop = (start: CustomLineOrder, payment: CustomLinePayment | null = null) => {
  const state = { order: start, payment, open: false, edits: 0 }
  let queue: Promise<unknown> = Promise.resolve()
  const ops: CustomLineOperations = {
    lock: ((_id, job) => {
      const run = queue.then(job)
      queue = run.catch(() => undefined)
      return run
    }) as CustomLineOperations["lock"],
    loadOrder: async () => structuredClone(state.order),
    payment: async () => state.payment,
    hasOpenEdit: async () => state.open,
    add: jest.fn(async (_orderId, line, _actor, check) => {
      await check()
      state.edits += 1
      state.order = {
        ...state.order,
        total: state.order.total + line.quantity * line.unit_price,
        items: [...state.order.items, { id: "item_new", quantity: line.quantity, unit_price: line.unit_price, metadata: line.metadata, vat_rate: 27 }],
      }
    }),
  }
  return { state, ops }
}

const done = {
  status: "done",
  item_id: "item_new",
  quantity: 2,
  unit_price: 1000,
  order_total: 12_000,
  vat_rate: 27,
}

describe("addCustomLine", () => {
  it("puts the line on with its marks, and answers with the new total and the VAT rate", async () => {
    const { ops, state } = shop(order())
    await expect(addCustomLine("order_1", REQUEST, ops)).resolves.toEqual(done)
    expect(state.order.items.at(-1)!.metadata).toEqual({
      acropora_line_item_kind: "custom",
      request_id: REQUEST.request_id,
      custom_request: { title: "Egyedi állvány", quantity: 2, unit_price: 1000 },
    })
    expect(ops.add).toHaveBeenCalledWith("order_1", expect.objectContaining({ title: "Egyedi állvány" }), "usr_1", expect.any(Function))
  })

  it("the same request twice, even at once, makes one line and both get it", async () => {
    const { ops, state } = shop(order())
    const both = await Promise.all([addCustomLine("order_1", REQUEST, ops), addCustomLine("order_1", REQUEST, ops)])
    expect(both).toEqual([done, done])
    expect(state.edits).toBe(1)
    // and later, with the total it saw long ago: the request id is looked at first
    await expect(addCustomLine("order_1", REQUEST, ops)).resolves.toEqual(done)
    expect(state.edits).toBe(1)
  })

  it("the same request id with other content is refused", async () => {
    const { ops, state } = shop(order())
    await addCustomLine("order_1", REQUEST, ops)
    await expect(addCustomLine("order_1", { ...REQUEST, unit_price: 999 }, ops)).resolves.toMatchObject({ status: "refused", code: "request_mismatch" })
    expect(state.edits).toBe(1)
  })

  it("another total than the colleague saw: nothing is added", async () => {
    const { ops, state } = shop(order({ total: 11_000 }))
    await expect(addCustomLine("order_1", REQUEST, ops)).resolves.toMatchObject({
      status: "refused",
      code: "order_changed",
      message: "A rendelés közben megváltozott, töltsd újra.",
    })
    expect(state.edits).toBe(0)
  })

  it("a total that is not quite whole is still the same total", async () => {
    const { ops } = shop(order({ total: 10_000 - 6.1e-12 }))
    await expect(addCustomLine("order_1", REQUEST, ops)).resolves.toMatchObject({ status: "done" })
  })

  it.each([
    ["canceled", { status: "canceled" }],
    ["a parcel is gone", { fulfillments: [{ id: "ful_1" }] }],
    ["past Kiszállítás", { business_status: "shipping" as never }],
    ["no business status", { business_status: null }],
  ])("refused by the order's state: %s", async (_name, over) => {
    const { ops, state } = shop(order(over))
    await expect(addCustomLine("order_1", REQUEST, ops)).resolves.toMatchObject({ status: "refused", code: "order_state" })
    expect(state.edits).toBe(0)
  })

  const card = (over: Partial<CustomLinePayment> = {}): CustomLinePayment => ({ online_card: true, amount: 10_000, captured: 0, joined: false, ...over })

  it.each([
    ["captured", card({ captured: 10_000 })],
    ["paid", card({ online_card: false, captured: 10_000 })],
    ["mixed_cart", card({ joined: true })],
  ])("refused because of the money: %s", async (code, payment) => {
    const { ops, state } = shop(order(), payment)
    await expect(addCustomLine("order_1", REQUEST, ops)).resolves.toMatchObject({ status: "refused", code })
    expect(state.edits).toBe(0)
  })

  it.each([
    ["a gift card or points", { total: 0, credit_line_total: 10_000 }],
    ["credit that leaves a hair above zero", { total: 6.1e-12, credit_line_total: 10_000 }],
    ["a 100 percent coupon", { total: 0, credit_line_total: 0 }],
  ])("an order covered in full counts as paid: %s", async (_name, over) => {
    const { ops, state } = shop(order(over))
    await expect(addCustomLine("order_1", { ...REQUEST, expected_total: 0 }, ops)).resolves.toMatchObject({ status: "refused", code: "paid" })
    expect(state.edits).toBe(0)
  })

  it("a held card, a pickup order within its hold, and a free line on a paid order all go through", async () => {
    await expect(addCustomLine("order_1", REQUEST, shop(order(), card()).ops)).resolves.toMatchObject({ status: "done" })
    await expect(addCustomLine("order_1", REQUEST, shop(order(), card({ joined: true, amount: 12_000 })).ops)).resolves.toMatchObject({ status: "done" })
    const free = { ...REQUEST, unit_price: 0 }
    await expect(addCustomLine("order_1", free, shop(order(), card({ captured: 10_000 })).ops)).resolves.toMatchObject({ status: "done" })
  })

  it("an edit already open: edit_open, whether it was there before or opened in between", async () => {
    const before = shop(order())
    before.state.open = true
    await expect(addCustomLine("order_1", REQUEST, before.ops)).resolves.toMatchObject({ status: "refused", code: "edit_open" })
    expect(before.ops.add).not.toHaveBeenCalled()

    const between = shop(order())
    between.ops.add = async () => {
      between.state.open = true
      throw { message: "Order already has an existing active order change" }
    }
    await expect(addCustomLine("order_1", REQUEST, between.ops)).resolves.toMatchObject({ status: "refused", code: "edit_open" })
  })

  it("the lock's timeout is busy; a refusal of the card hold's rules keeps its own sentence", async () => {
    const busy = shop(order())
    busy.ops.lock = (async () => {
      throw new MedusaError(MedusaError.Types.CONFLICT, "Ezen a rendelésen épp fut egy fizetési művelet.")
    }) as CustomLineOperations["lock"]
    await expect(addCustomLine("order_1", REQUEST, busy.ops)).resolves.toEqual({
      status: "refused",
      code: "busy",
      message: "Ezen a rendelésen épp fut egy fizetési művelet.",
    })

    const held = shop(order())
    held.ops.add = async () => {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "A zárolás nem tartható meg.")
    }
    await expect(addCustomLine("order_1", REQUEST, held.ops)).resolves.toEqual({ status: "refused", code: "order_state", message: "A zárolás nem tartható meg." })
  })

  it("an unknown order is not found; an unknown failure is not swallowed", async () => {
    const gone = shop(order())
    gone.ops.loadOrder = async () => null
    await expect(addCustomLine("order_x", REQUEST, gone.ops)).resolves.toEqual({ status: "not_found" })

    const broken = shop(order())
    broken.ops.add = async () => {
      throw new Error("database gone")
    }
    await expect(addCustomLine("order_1", REQUEST, broken.ops)).rejects.toThrow("database gone")
  })
})
