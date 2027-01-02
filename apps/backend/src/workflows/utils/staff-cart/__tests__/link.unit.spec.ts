import { linkExpiresAt } from "../../order-payment/payment-link"
import { MedusaError } from "@medusajs/framework/utils"

import {
  assertLinkable,
  changeStaffCartContact,
  contactAnswersOf,
  contactMatches,
  newStaffLink,
  openStaffCartLink,
  STAFF_CART_METADATA_KEY,
  STAFF_LINK_CODES,
  STAFF_LINK_MAX_WRONG,
  STAFF_LINK_METADATA_KEY,
  type StaffCart,
  type StaffLinkOperations,
  viewStaffLink,
} from "../link"

const SECRET = "made-up-secret-for-the-staff-link-tests-0000" // scan-secrets: allow - a made-up test value
const NOW = new Date("2027-01-02T10:00:00Z")
const now = () => NOW

const cartWith = (over: Partial<StaffCart> = {}): StaffCart => ({
  id: "cart_kitalalt_01",
  email: "teszt.vevo@example.com",
  customer_id: "cus_kitalalt",
  completed_at: null,
  metadata: { [STAFF_CART_METADATA_KEY]: { by: "os_user_1", at: NOW.toISOString() } },
  items: [
    {
      id: "line_1",
      variant_id: "variant_1",
      product_title: "Kitalált pumpa",
      variant_title: "2000 l/h",
      title: "2000 l/h",
      thumbnail: null,
      quantity: 2,
      unit_price: 6000,
      total: 12000,
    },
  ],
  item_total: 12000,
  total: 12000,
  account_bound: false,
  has_payment_session: false,
  shipping_address: {
    first_name: "Teszt",
    last_name: "Vevő",
    address_1: "Próba utca 1.",
    city: "Próbaváros",
    postal_code: "1111",
    phone: "+36 30 111 2222",
  },
  ...over,
})

/** A cart in memory with a link on it; the metadata write merges one key, as the cart module does. */
const world = (over: Partial<StaffCart> = {}) => {
  const cart = cartWith(over)
  const { token, record } = newStaffLink(cart.id, "os_user_1", SECRET, NOW)
  cart.metadata = { ...cart.metadata, [STAFF_LINK_METADATA_KEY]: record }
  const calls: string[] = []
  const ops: StaffLinkOperations = {
    load: async (id) => (id === cart.id ? structuredClone(cart) : null),
    writeMetadata: async (_id, key, value) => {
      cart.metadata = { ...cart.metadata, [key]: value }
    },
    underLock: (_id, job) => job(),
    refreshPrices: async () => {
      calls.push("refresh")
    },
    hold: async (_id, variants) => {
      calls.push(`hold:${variants.join(",")}`)
    },
  }
  return { cart, token, record, ops, calls }
}

const codeOf = async (job: Promise<unknown>) => {
  try {
    await job
  } catch (error) {
    return (error as MedusaError).code
  }
  return "no refusal"
}

describe("viewing the link", () => {
  it("re-prices, then shows lines and money and nothing about the person or the cart id", async () => {
    const { token, ops, calls } = world()
    const view = await viewStaffLink(token, ops, SECRET, now)
    expect(calls).toEqual(["refresh"])
    expect(view.item_total).toBe(12000)
    expect(view.answers).toEqual(["postal_code", "phone"])
    expect(view.items).toEqual([
      {
        product_title: "Kitalált pumpa",
        variant_title: "2000 l/h",
        thumbnail: null,
        quantity: 2,
        unit_price: 6000,
        total: 12000,
      },
    ])
    const answer = JSON.stringify(view)
    for (const secret of ["cart_kitalalt_01", "example.com", "Teszt", "Próba", "1111", "111 2222", "cus_kitalalt"]) {
      expect(answer).not.toContain(secret)
    }
  })

  it("leaves the prices alone once a payment has started", async () => {
    const { token, ops, calls } = world({ has_payment_session: true })
    await viewStaffLink(token, ops, SECRET, now)
    await openStaffCartLink(token, { postal_code: "1111" }, ops, SECRET, now)
    expect(calls).toEqual(["hold:variant_1"])
  })

  it("does not hold a piece: a mail scanner opening the page takes nothing", async () => {
    const { token, ops, calls } = world()
    await viewStaffLink(token, ops, SECRET, now)
    expect(calls.filter((call) => call.startsWith("hold"))).toEqual([])
  })

  it.each([
    ["a placed order", { completed_at: NOW }, STAFF_LINK_CODES.completed],
  ])("is closed for %s", async (_name, over, code) => {
    const { token, ops, calls } = world(over)
    expect(await codeOf(viewStaffLink(token, ops, SECRET, now))).toBe(code)
    expect(calls).toEqual([])
  })

  it("is closed once a newer link was sent", async () => {
    const { cart, token, ops } = world()
    const newer = newStaffLink(cart.id, "os_user_1", SECRET, NOW)
    cart.metadata = { ...cart.metadata, [STAFF_LINK_METADATA_KEY]: newer.record }
    expect(await codeOf(viewStaffLink(token, ops, SECRET, now))).toBe(STAFF_LINK_CODES.superseded)
    await expect(viewStaffLink(newer.token, ops, SECRET, now)).resolves.toBeDefined()
  })

  it("lives to the end of the sixth day", async () => {
    const { token, ops } = world()
    const end = linkExpiresAt(NOW).getTime()
    const at = (ms: number) => () => new Date(ms)
    await expect(viewStaffLink(token, ops, SECRET, at(end))).resolves.toBeDefined()
    expect(await codeOf(viewStaffLink(token, ops, SECRET, at(end + 1)))).toBe(STAFF_LINK_CODES.expired)
  })

  it("finds nothing for a forged token, and for a cart that is not a colleague's", async () => {
    const { ops } = world()
    expect(await codeOf(viewStaffLink("forged", ops, SECRET, now))).toBe(STAFF_LINK_CODES.notFound)
    const own = world({ metadata: {} })
    own.cart.metadata = { [STAFF_LINK_METADATA_KEY]: own.record }
    expect(await codeOf(viewStaffLink(own.token, own.ops, SECRET, now))).toBe(STAFF_LINK_CODES.notFound)
  })
})

describe("opening the link", () => {
  it("gives the cart id for the right postcode, after re-pricing and holding the pieces", async () => {
    const { token, ops, calls } = world()
    const opened = await openStaffCartLink(token, { postal_code: "1111" }, ops, SECRET, now)
    expect(opened.cart_id).toBe("cart_kitalalt_01")
    expect(opened.held).toBeNull()
    expect(calls).toEqual(["refresh", "hold:variant_1"])
  })

  it("says which piece another cart holds, and still opens", async () => {
    const { token, ops } = world()
    ops.hold = async () => {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "A kitalált darab most más kosarában van.")
    }
    const opened = await openStaffCartLink(token, { postal_code: "1111" }, ops, SECRET, now)
    expect(opened.held).toBe("A kitalált darab most más kosarában van.")
    expect(opened.cart_id).toBe("cart_kitalalt_01")
  })

  it("counts a wrong answer and gives nothing", async () => {
    const { cart, token, ops, calls } = world()
    expect(await codeOf(openStaffCartLink(token, { postal_code: "9999" }, ops, SECRET, now))).toBe(
      STAFF_LINK_CODES.contactMismatch
    )
    expect((cart.metadata![STAFF_LINK_METADATA_KEY] as { wrong: number }).wrong).toBe(1)
    expect(calls).toEqual([])
  })

  it("closes for good after ten wrong answers, the right one included", async () => {
    const { token, ops } = world()
    for (let attempt = 0; attempt < STAFF_LINK_MAX_WRONG; attempt++) {
      expect(await codeOf(openStaffCartLink(token, { postal_code: "9999" }, ops, SECRET, now))).toBe(
        STAFF_LINK_CODES.contactMismatch
      )
    }
    expect(await codeOf(openStaffCartLink(token, { postal_code: "1111" }, ops, SECRET, now))).toBe(
      STAFF_LINK_CODES.locked
    )
    expect(await codeOf(viewStaffLink(token, ops, SECRET, now))).toBe(STAFF_LINK_CODES.locked)
  })
})

describe("what can open the link", () => {
  it.each([
    [{ postal_code: "1111" }, ["postal_code"]],
    [{ phone: "06 30 111 2222" }, ["phone"]],
    [{ postal_code: "1111", phone: "-" }, ["postal_code"]],
    [{}, []],
  ])("%j: %j", (address, answers) => {
    expect(contactAnswersOf(address)).toEqual(answers)
  })
})

describe("correcting the contact", () => {
  const changing = (over: Partial<StaffCart> = {}) => {
    const w = world(over)
    const order: string[] = []
    const ops = {
      ...w.ops,
      writeMetadata: async (id: string, key: string, value: unknown) => {
        order.push("revoke")
        await w.ops.writeMetadata(id, key, value)
      },
      update: async () => {
        order.push("update")
      },
    }
    return { ...w, ops, order }
  }

  it("ends the link before the cart changes", async () => {
    const { cart, token, ops, order } = changing()
    await changeStaffCartContact(cart, { email: "jo.cim@example.com" }, ops)
    expect(order).toEqual(["revoke", "update"])
    expect(await codeOf(viewStaffLink(token, ops, SECRET, now))).toBe(STAFF_LINK_CODES.superseded)
    expect(await codeOf(openStaffCartLink(token, { postal_code: "1111" }, ops, SECRET, now))).toBe(
      STAFF_LINK_CODES.superseded
    )
  })

  it("does not move an account's cart to another address, and then changes nothing", async () => {
    const { cart, token, ops, order } = changing({ account_bound: true })
    await expect(changeStaffCartContact(cart, { email: "mas@example.com" }, ops)).rejects.toThrow("fiók")
    expect(order).toEqual([])
    await expect(viewStaffLink(token, ops, SECRET, now)).resolves.toBeDefined()
    await changeStaffCartContact(cart, { shipping_address: { postal_code: "2222" } }, ops)
    expect(order).toEqual(["revoke", "update"])
  })
})

describe("whose cart it is", () => {
  it.each([true, false])("the opening says account_bound: %s", async (account_bound) => {
    const { token, ops } = world({ account_bound })
    expect((await openStaffCartLink(token, { postal_code: "1111" }, ops, SECRET, now)).account_bound).toBe(account_bound)
  })
})

describe("the contact check", () => {
  const address = { postal_code: "1111", phone: "+36 30 111 2222" }

  it.each([
    [{ postal_code: "1111" }, true],
    [{ postal_code: " 1111 " }, true],
    [{ postal_code: "1112" }, false],
    [{ phone: "06 30 111 2222" }, true],
    [{ phone: "0036301112222" }, true],
    [{ phone: "30/111-2222" }, true],
    [{ phone: "06 30 111 2223" }, false],
    [{ phone: "111 2222" }, false],
    [{}, false],
  ])("%j: %s", (answer, matches) => {
    expect(contactMatches(address, answer)).toBe(matches)
  })

  it("matches nothing the cart does not have", () => {
    expect(contactMatches(null, { postal_code: "" })).toBe(false)
    expect(contactMatches({}, { postal_code: "" })).toBe(false)
    expect(contactMatches({}, { phone: "06 30 111 2222" })).toBe(false)
  })
})

describe("what must stand before a link goes out", () => {
  it.each([
    ["a placed order", { completed_at: NOW }],
    ["an empty cart", { items: [] }],
    ["no e-mail", { email: null }],
    ["neither postcode nor phone", { shipping_address: { city: "Próbaváros", phone: "-" } }],
    ["no address", { shipping_address: null }],
  ])("refuses %s", (_name, over) => {
    expect(() => assertLinkable(cartWith(over))).toThrow(MedusaError)
  })

  it.each([
    [{ postal_code: "1111" }],
    [{ phone: "06 30 111 2222" }],
  ])("is content with %j", (shipping_address) => {
    expect(() => assertLinkable(cartWith({ shipping_address }))).not.toThrow()
  })
})
