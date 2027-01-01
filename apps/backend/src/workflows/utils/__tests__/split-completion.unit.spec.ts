import {
  shippingProfileGaps,
  PARENT_CART_METADATA_KEY,
  PICKUP_CART_METADATA_KEY,
  SplitCart,
  SplitLine,
  SharedPaymentOperations,
  SplitOperations,
  SPLIT_LOCK_KEY,
  PARENT_CANCEL_METADATA_KEY,
  STRIPE_SHARE,
  rejoinAndClearSharedSplit,
  chooseCardPayment,
  completeSplitCart,
  startCardPayment as startCard,
  type CardStartConfig,
  type SharedPaymentOperations,
  pickupCartMetadata,
  sessionStartFacts,
} from "../split-completion"
import { CART_PRICE_CHANGED_CODE, priceChangedError } from "../cart-price-guard"

/**
 * THE SPLIT COMPLETION (P4-2a2). An in-memory shop stands in for Medusa: carts,
 * lines, payment choices and the orders made from them, with a log of every
 * call and a switch to make any one call fail.
 *
 * What must fail: the pickup lines not reaching their own order; the shipped
 * cart completed before its payment is re-made; a failed shipped completion
 * leaving the lines split; a failed pickup completion undoing the shipped
 * order; a repeated call making a third cart or a second order.
 */

const PAY_AT_STORE = "pp_system_default"
const STRIPE = "pp_stripe_stripe"
/** Unit prices for the in-memory totals. */
const PRICE: Record<string, number> = { v_eszkoz: 4950, v_korall: 8500 }
const PRICE_TOTAL = (c: SplitCart) =>
  c.items.reduce((sum, l) => sum + (PRICE[l.variant_id ?? ""] ?? 0) * l.quantity, 0)
const COD = "pp_acropora_cod"

type Shop = {
  carts: Map<string, SplitCart>
  split: Map<string, string[]>
  log: string[]
  failOn: Set<string>
  links: [string, string][]
  warnings: string[]
  /** Variants whose product is not on the store pickup's profile. */
  profileGaps: Set<string>
  /** The discount Medusa would compute on a cart; none by default. */
  discountOf: (c: SplitCart) => number
  /** The keys the jobs were run under, in order. */
  locks: string[]
  /** The carts whose prices were re-checked, in order (card ae3b5c4d). */
  repriced: string[]
  /** The carts whose prices moved since the customer's last cart operation: the re-check stops them. */
  priceMoved: Set<string>
  /** The orders closed as unsuccessful. */
  closed: Set<string>
  ops: SharedPaymentOperations
}

const line = (id: string, variant: string, quantity = 1): SplitLine => ({
  id,
  variant_id: variant,
  quantity,
})

const cart = (id: string, items: SplitLine[], extra: Partial<SplitCart> = {}): SplitCart => ({
  id,
  completed_at: null,
  order_id: null,
  metadata: {},
  items,
  payment_provider_id: COD,
  pickup_promo_codes: [],
  has_shipping_method: true,
  shared_payment: false,
  ...extra,
})

const makeShop = (carts: SplitCart[], split: Record<string, string[]>): Shop => {
  const shop = {
    carts: new Map(carts.map((c) => [c.id, structuredClone(c)])),
    split: new Map(Object.entries(split)),
    log: [] as string[],
    stripeStartData: [] as Record<string, unknown>[],
    failOn: new Set<string>(),
    links: [] as [string, string][],
    warnings: [] as string[],
    profileGaps: new Set<string>(),
    discountOf: () => 0,
    locks: [] as string[],
    repriced: [] as string[],
    priceMoved: new Set<string>(),
    closed: new Set<string>(),
  } as Shop
  // A real mutex per key: a second job waits for the first to finish.
  const queues = new Map<string, Promise<unknown>>()
  let lineSeq = 0
  let cartSeq = 0
  let orderSeq = 0
  const step = (name: string) => {
    shop.log.push(name)
    if (shop.failOn.has(name)) throw new Error(`${name} failed`)
  }
  const get = (id: string) => shop.carts.get(id)!
  // a pickup product stays one after its line is moved back under a new id, as with the real shipping classes
  const pickupVariants = new Map(
    carts.map((c) => [c.id, new Set(c.items.filter((l) => (split[c.id] ?? []).includes(l.id)).map((l) => l.variant_id))])
  )

  shop.ops = {
    loadCart: async (id) => structuredClone(shop.carts.get(id) ?? null),
    splitLineIds: async (id) => {
      const lines = new Set(get(id).items.map((l) => l.id))
      const movedBack = get(id)
        .items.filter((l) => l.id.startsWith("line_new_") && pickupVariants.get(id)?.has(l.variant_id))
        .map((l) => l.id)
      return [...(shop.split.get(id) ?? []).filter((l) => lines.has(l)), ...movedBack]
    },
    unlinkPickupCart: async (id) => {
      step(`unlinkPickupCart ${id}`)
      get(id).metadata = { ...get(id).metadata, [PICKUP_CART_METADATA_KEY]: null }
    },
    createPickupCart: async (from) => {
      step(`createPickupCart ${from.id}`)
      const id = `cart_pickup_${++cartSeq}`
      shop.carts.set(
        id,
        cart(id, [], {
          metadata: { [PARENT_CART_METADATA_KEY]: from.id },
          payment_provider_id: null,
          has_shipping_method: false,
        })
      )
      get(from.id).metadata = {
        ...get(from.id).metadata,
        [PICKUP_CART_METADATA_KEY]: id,
      }
      return id
    },
    addLines: async (id, lines) => {
      step(`addLines ${id} ${lines.map((l) => l.variant_id).join(",")}`)
      for (const l of lines) get(id).items.push({ ...l, id: `line_new_${++lineSeq}` })
    },
    deleteLines: async (id, ids) => {
      step(`deleteLines ${id} ${ids.join(",")}`)
      get(id).items = get(id).items.filter((l) => !ids.includes(l.id))
      // Medusa drops the payment session when the total changes.
      if (ids.length) get(id).payment_provider_id = null
    },
    applyPromotions: async (id, codes) => {
      step(`applyPromotions ${id} ${codes.join(",")}`)
    },
    pickupProfileGaps: async (lines) => {
      step(`pickupProfileGaps ${lines.map((l) => l.variant_id).join(",")}`)
      return lines
        .filter((l) => shop.profileGaps.has(l.variant_id ?? ""))
        .map((l) => `prod_${l.variant_id}`)
    },
    setStorePickup: async (id) => {
      step(`setStorePickup ${id}`)
      get(id).has_shipping_method = true
    },
    ensurePayment: async (id, provider) => {
      step(`ensurePayment ${id} ${provider}`)
      get(id).payment_provider_id = provider
    },
    recordPickupCodes: async (pickupId) => {
      step(`recordPickupCodes ${pickupId}`)
    },
    releaseSharedCodeUses: async (shippedId, pickupId, sharedPayment) => {
      step(`releaseSharedCodeUses ${shippedId} ${pickupId}${sharedPayment ? " shared" : ""}`)
      return {
        assertDiscounted: async () => step(`assertDiscounted ${pickupId}`),
        takeBack: async () => {
          shop.log.push(`takeUsesBack ${pickupId}`)
        },
      }
    },
    complete: async (id) => {
      step(`complete ${id}`)
      const c = get(id)
      if (!c.payment_provider_id) throw new Error(`no payment on ${id}`)
      c.completed_at = "2026-09-29T18:30:00Z"
      c.order_id = `order_${++orderSeq}`
      return c.order_id
    },
    closedUnsuccessfully: async (orderId) => shop.closed.has(orderId),
    linkOrders: async (parent, pickup) => {
      step(`linkOrders ${parent} ${pickup}`)
      shop.links.push([parent, pickup])
    },
    warn: (message) => shop.warnings.push(message),
    refreshPrices: async (id) => {
      shop.repriced.push(id)
      if (shop.priceMoved.has(id)) throw priceChangedError(["l1"])
    },
    discountTotal: async (id) => shop.discountOf(get(id)),
    dropCashOnDeliveryFee: async (id) => {
      step(`dropCashOnDeliveryFee ${id}`)
    },
    clearPayment: async (id) => {
      step(`clearPayment ${id}`)
      get(id).payment_provider_id = null
      get(id).shared_payment = false
    },
    withLock: async (id, job) => {
      const key = SPLIT_LOCK_KEY(id)
      shop.locks.push(key)
      const before = queues.get(key) ?? Promise.resolve()
      const run = before.then(job, job)
      queues.set(key, run.catch(() => undefined))
      return run
    },
    // the lock Medusa's completion takes (the cart's id): the completion, the webhook and the hold release queue on it
    withCartLock: async (id, job) => {
      const key = `cart:${id}`
      const before = queues.get(key) ?? Promise.resolve()
      const run = before.then(job, job)
      queues.set(key, run.catch(() => undefined))
      return run
    },
    cartTotal: async (id) =>
      get(id).items.reduce((sum, l) => sum + (PRICE[l.variant_id ?? ""] ?? 0) * l.quantity, 0),
    startPayment: async (id, provider, data, factsKey) => {
      const keys = Object.keys(data).filter((k) => k.startsWith("stripe"))
      const joint = data.stripe_joint as { total: number } | undefined
      const joined = data.stripe_joined
      const jointTotal = joint?.total
      step(
        `startPayment ${id} ${provider} ${JSON.stringify(keys)}${jointTotal !== undefined ? ` ${jointTotal}` : ""}${
          factsKey !== "stripe_share" ? ` key=${factsKey}` : ""
        }`
      )
      const c = get(id)
      c.payment_provider_id = provider
      c.shared_payment = true
      c.payment_intent_id = "pi_1"
      if (joined) {
        return { ...(joined as object), joined: true }
      }
      c.shared_payment = !!joint
      shop.stripeStartData.push(data)
      // what the real operation gives back (`sessionStartFacts`): a joint
      // session its share facts, a plain one only its own client secret
      return joint
        ? { transactionId: "pi_1", total: joint.total, own: PRICE_TOTAL(c), clientSecret: "pi_1_secret" }
        : { clientSecret: "pi_1_secret" }
    },
  }
  return shop
}

const config = {
  payAtStoreProviderId: PAY_AT_STORE,
  onlineCardProviderIds: [STRIPE],
}
const CARD = { providerId: STRIPE, share: STRIPE_SHARE }

/** The whole cart's total, both halves when it is split: what an up to date page shows beside the button. */
const pageTotal = async (cartId: string, ops: SharedPaymentOperations) => {
  const linked = (await ops.loadCart(cartId))?.metadata?.[PICKUP_CART_METADATA_KEY] as string | undefined
  return (await ops.cartTotal(cartId)) + (linked ? await ops.cartTotal(linked) : 0)
}

/** The card start of a customer whose page is up to date, unless the test says what the page showed. */
const startCardPayment = async (
  cartId: string,
  ops: SharedPaymentOperations,
  config: Omit<CardStartConfig, "seenTotal"> & { seenTotal?: number | null }
) => startCard(cartId, ops, { seenTotal: await pageTotal(cartId, ops), ...config })

const vegyes = () =>
  makeShop(
    [cart("cart_1", [line("l1", "v_eszkoz"), line("l2", "v_korall", 2)], { pickup_promo_codes: ["TAVASZ"] })],
    { cart_1: ["l2"] }
  )

describe("completing a mixed cart", () => {
  it("makes two orders: the shipped one first, then the pickup one, linked", async () => {
    const shop = vegyes()

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result).toEqual({ order_ids: ["order_1", "order_2"], pending_pickup_cart_id: null })
    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id)).toEqual(["v_eszkoz"])
    const pickup = shop.carts.get("cart_pickup_1")!
    expect(pickup.items.map((l) => [l.variant_id, l.quantity])).toEqual([["v_korall", 2]])
    expect(pickup.payment_provider_id).toBe(PAY_AT_STORE)
    expect(shop.links).toEqual([["order_1", "order_2"]])
    expect(shop.log).toEqual([
      "pickupProfileGaps v_korall",
      "createPickupCart cart_1",
      "addLines cart_pickup_1 v_korall",
      "deleteLines cart_1 l2",
      "applyPromotions cart_pickup_1 TAVASZ",
      "setStorePickup cart_pickup_1",
      "recordPickupCodes cart_pickup_1",
      `ensurePayment cart_1 ${COD}`,
      "complete cart_1",
      "releaseSharedCodeUses cart_1 cart_pickup_1",
      `ensurePayment cart_pickup_1 ${PAY_AT_STORE}`,
      "assertDiscounted cart_pickup_1",
      "complete cart_pickup_1",
      "linkOrders order_1 order_2",
    ])
  })

  it("re-makes the shipped cart's own payment choice after the move, before completing it", async () => {
    const shop = vegyes()
    await completeSplitCart("cart_1", shop.ops, config)
    expect(shop.log.indexOf(`ensurePayment cart_1 ${COD}`)).toBeLessThan(
      shop.log.indexOf("complete cart_1")
    )
    expect(shop.log.indexOf("deleteLines cart_1 l2")).toBeLessThan(
      shop.log.indexOf(`ensurePayment cart_1 ${COD}`)
    )
  })

  it("refuses a mixed cart without a payment choice, and moves nothing", async () => {
    const shop = makeShop(
      [cart("cart_1", [line("l1", "v_eszkoz"), line("l2", "v_korall")], { payment_provider_id: null })],
      { cart_1: ["l2"] }
    )
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(
      "No payment method is selected"
    )
    expect(shop.log).toEqual([])
  })

  /*
    A CARD CHOSEN FOR THE WHOLE CART. The split
    below re-creates the shipped cart's session, which would discard a payment
    the customer already confirmed. What must fail: the lines moving, or a new
    session, before the refusal.
  */
  it("refuses a card chosen for the whole mixed cart, and moves nothing", async () => {
    const shop = makeShop(
      [cart("cart_1", [line("l1", "v_eszkoz"), line("l2", "v_korall")], { payment_provider_id: STRIPE })],
      { cart_1: ["l2"] }
    )
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(
      "A card payment for a cart with pickup-only items starts split"
    )
    expect(shop.log).toEqual([])
    expect(shop.carts.get("cart_1")!.items).toHaveLength(2)
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBe(STRIPE)
  })
})

describe("the pickup order must be possible before the first order", () => {
  // Measured on stage, 2026-09-29: a pickup product without a shipping
  // profile let the shipped order through and left the pickup cart pending.
  it("a pickup product off the store pickup's profile refuses the placement, with nothing moved", async () => {
    const shop = vegyes()
    shop.profileGaps.add("v_korall")

    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(
      "Some pickup items cannot be collected in the shop yet"
    )
    expect(shop.log).toEqual(["pickupProfileGaps v_korall"])
    expect(shop.carts.get("cart_1")!.items).toHaveLength(2)
    expect(shop.warnings[0]).toContain("prod_v_korall")
  })

  it("a cart that is not mixed is not checked", async () => {
    const shop = makeShop([cart("cart_1", [line("l1", "v_eszkoz")])], {})
    shop.profileGaps.add("v_eszkoz")
    await completeSplitCart("cart_1", shop.ops, config)
    expect(shop.log).toEqual(["complete cart_1"])
  })
})

describe("which products are off the store pickup's profile", () => {
  const variants = [
    { id: "v1", product: { id: "p1", shipping_profile: { id: "sp_default" } } },
    { id: "v2", product: { id: "p2", shipping_profile: null } },
    { id: "v3", product: { id: "p3", shipping_profile: { id: "sp_masik" } } },
  ]

  it("names the products without the pickup's profile, once each", () => {
    expect(
      shippingProfileGaps(variants, ["v1", "v2", "v3", "v2"], "sp_default")
    ).toEqual(["p2", "p3"])
  })

  it("a variant it cannot find, or an unknown pickup profile, is a gap", () => {
    expect(shippingProfileGaps(variants, ["v9"], "sp_default")).toEqual([
      "variant v9",
    ])
    expect(shippingProfileGaps(variants, ["v1"], null)).toEqual(["p1"])
  })
})

describe("configuration", () => {
  it("without payment in the shop configured, refuses before moving anything", async () => {
    const shop = vegyes()
    await expect(
      completeSplitCart("cart_1", shop.ops, {
        payAtStoreProviderId: "",
        onlineCardProviderIds: [],
      })
    ).rejects.toThrow("Payment in the shop is not configured")
    expect(shop.log).toEqual([])
  })
})

describe("when a step fails", () => {
  it("a failed shipped completion moves the pickup lines back, and makes no order", async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_1")

    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(
      "complete cart_1 failed"
    )
    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()).toEqual([
      "v_eszkoz",
      "v_korall",
    ])
    expect(shop.carts.get("cart_pickup_1")!.items).toEqual([])
    expect(shop.links).toEqual([])
  })

  /*
    THE CUSTOMER DROPS THE PICKUP ITEM AFTER A REFUSED PLACEMENT (card 2dbd6e5f; measured on the test shop 2026-12-26: the card
    was confirmed and then refused, cash on delivery made an order that waited for an empty pickup one).
  */
  const refusedThenDropped = async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_1")
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow()
    shop.failOn.clear()
    const main = shop.carts.get("cart_1")!
    main.items = main.items.filter((l) => l.variant_id !== "v_korall")
    shop.log.length = 0
    return shop
  }

  it.each([
    ["cash on delivery", COD],
    ["card", STRIPE],
  ])("with the pickup item dropped it is an ordinary order, paid by %s", async (_name, provider) => {
    const shop = await refusedThenDropped()
    shop.carts.get("cart_1")!.payment_provider_id = provider

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result).toEqual({ order_ids: ["order_1"], pending_pickup_cart_id: null })
    expect(shop.log).toEqual(["unlinkPickupCart cart_1", "complete cart_1"])
    expect(shop.carts.get("cart_1")!.metadata?.[PICKUP_CART_METADATA_KEY]).toBeNull()
  })

  it("with the pickup item dropped a card starts as a plain payment", async () => {
    const shop = await refusedThenDropped()

    const started = await startCardPayment("cart_1", shop.ops, { ...CARD, allowSplit: false })

    expect(started).toMatchObject({ pickup_cart_id: null, pickup_total: 0 })
    expect(shop.log).toContain("unlinkPickupCart cart_1")
    expect(shop.log.filter((l) => l.startsWith("startPayment"))).toEqual([`startPayment cart_1 ${STRIPE} []`])
  })

  // a cart already placed with the leftover link (before this fix): the retry job's call ends it
  it("a placed cart that names an emptied pickup cart has one order, and the link goes", async () => {
    const shop = await refusedThenDropped()
    Object.assign(shop.carts.get("cart_1")!, { completed_at: "2026-12-26T00:00:00Z", order_id: "order_9" })

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result).toEqual({ order_ids: ["order_9"], pending_pickup_cart_id: null })
    expect(shop.log).toEqual(["unlinkPickupCart cart_1"])
  })

  // barracuda, #1274: with a shared payment the card holds the pickup part too, so the link (and the OS entry with it) stays
  it("a placed cart with a shared payment keeps the link to an emptied pickup cart", async () => {
    const shop = await refusedThenDropped()
    Object.assign(shop.carts.get("cart_1")!, {
      completed_at: "2026-12-26T00:00:00Z",
      order_id: "order_9",
      shared_payment: true,
    })
    // Medusa does not place an empty cart (measured on the test shop, 2026-12-26)
    shop.failOn.add("complete cart_pickup_1")

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result.pending_pickup_cart_id).toBe("cart_pickup_1")
    expect(shop.log).not.toContain("unlinkPickupCart cart_1")
  })

  it("the next attempt reuses the emptied pickup cart, and succeeds", async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_1")
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow()
    shop.failOn.clear()
    shop.carts.get("cart_1")!.payment_provider_id = COD

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result.order_ids).toHaveLength(2)
    expect([...shop.carts.keys()].filter((k) => k.startsWith("cart_pickup"))).toEqual([
      "cart_pickup_1",
    ])
    // the animal is on the reused cart again, not an empty order
    expect(shop.carts.get("cart_pickup_1")!.items.map((l) => l.variant_id)).toEqual(["v_korall"])
    expect(shop.log).not.toContain("unlinkPickupCart cart_1")
  })

  // A move that stopped half way (added to the pickup cart, not yet removed
  // from the shipped one) must not put the live animal on the pickup order
  // twice when the call is repeated.
  it("a repeated call after a half-done move does not add the lines twice", async () => {
    const shop = vegyes()
    shop.failOn.add("deleteLines cart_1 l2")
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(
      "deleteLines cart_1 l2 failed"
    )
    shop.failOn.clear()

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result.order_ids).toHaveLength(2)
    expect(
      shop.carts.get("cart_pickup_1")!.items.map((l) => [l.variant_id, l.quantity])
    ).toEqual([["v_korall", 2]])
  })

  it("a failed pickup completion keeps the shipped order and names the pickup cart", async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_pickup_1")

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result).toEqual({ order_ids: ["order_1"], pending_pickup_cart_id: "cart_pickup_1" })
    expect(shop.warnings[0]).toContain("cart_pickup_1")
  })

  // ONE PURCHASE IS ONE USE OF A CODE (card 5e0756d5): the use given back for the pickup cart is counted by its
  // completion; without a pickup order it has to be taken again, or a single-use code is usable once more.
  it("takes the code's use back only when the pickup order was not made", async () => {
    const failed = vegyes()
    failed.failOn.add("complete cart_pickup_1")
    await completeSplitCart("cart_1", failed.ops, config)
    expect(failed.log.filter((l) => l.startsWith("takeUsesBack"))).toEqual(["takeUsesBack cart_pickup_1"])

    const made = vegyes()
    await completeSplitCart("cart_1", made.ops, config)
    expect(made.log.filter((l) => l.startsWith("takeUsesBack"))).toEqual([])
  })

  it("leaves the use counted by the completion when only the linking fails", async () => {
    const shop = vegyes()
    shop.failOn.add("linkOrders order_1 order_2")

    await completeSplitCart("cart_1", shop.ops, config)

    expect(shop.log).toContain("complete cart_pickup_1")
    expect(shop.log.filter((l) => l.startsWith("takeUsesBack"))).toEqual([])
  })

  // card c550937d: a close that could not cancel (a parcel is out) leaves no `canceled_at` to stop the retry
  it("an order closed as unsuccessful without a cancel gets no pickup order", async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_pickup_1")
    const first = await completeSplitCart("cart_1", shop.ops, config)
    expect(first.pending_pickup_cart_id).toBe("cart_pickup_1")
    shop.failOn.clear()
    shop.log.length = 0
    shop.closed.add(first.order_ids[0]!)

    expect(await completeSplitCart("cart_1", shop.ops, config)).toEqual({ order_ids: first.order_ids, pending_pickup_cart_id: null })
    expect(shop.log.filter((l) => l.startsWith("complete "))).toEqual([])
  })

  it("calling again after that finishes the pickup order, without a second shipped order", async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_pickup_1")
    await completeSplitCart("cart_1", shop.ops, config)
    shop.failOn.clear()

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result).toEqual({ order_ids: ["order_1", "order_2"], pending_pickup_cart_id: null })
    expect(shop.log.filter((l) => l === "complete cart_1")).toHaveLength(1)
  })

  it("a call after both orders exist changes nothing but the link, which is safe to repeat", async () => {
    const shop = vegyes()
    await completeSplitCart("cart_1", shop.ops, config)
    const before = shop.log.length

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result.order_ids).toEqual(["order_1", "order_2"])
    expect(shop.log.slice(before)).toEqual(["linkOrders order_1 order_2"])
  })
})

/**
 * THE PICKUP LINK IS CHECKED FROM BOTH SIDES (audit A4). What must fail: a
 * shipped cart whose metadata names a cart that does not name it back being
 * used (lines moved into or out of a stranger's cart, a stranger's cart
 * completed), on any of the four paths that read the link.
 */
describe("a pickup cart that does not name the shipped cart back", () => {
  const strangerShop = () => {
    const shop = makeShop(
      [
        cart("cart_1", [line("l1", "v_eszkoz"), line("l2", "v_korall", 2)], {
          metadata: { [PICKUP_CART_METADATA_KEY]: "cart_idegen" },
        }),
        cart("cart_idegen", [line("l9", "v_korall")], { metadata: { [PARENT_CART_METADATA_KEY]: "cart_masik" } }),
      ],
      { cart_1: ["l2"] }
    )
    const lines = () => [...shop.carts.values()].map((c) => c.items.map((l) => l.id))
    return { shop, before: lines(), lines }
  }
  const refused = /does not name it back/

  it("completing refuses and moves nothing", async () => {
    const { shop, before, lines } = strangerShop()
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(refused)
    expect(lines()).toEqual(before)
    expect(shop.log.filter((l) => /^(addLines|deleteLines|complete|ensurePayment)/.test(l))).toEqual([])
  })

  it("starting the card payment refuses and moves nothing", async () => {
    const { shop, before, lines } = strangerShop()
    await expect(startCardPayment("cart_1", shop.ops, CARD)).rejects.toThrow(refused)
    expect(lines()).toEqual(before)
  })

  it("rejoining refuses and moves nothing", async () => {
    const { shop, before, lines } = strangerShop()
    shop.carts.get("cart_1")!.shared_payment = true
    await expect(rejoinAndClearSharedSplit("cart_1", shop.ops)).rejects.toThrow(refused)
    expect(lines()).toEqual(before)
  })

  it("a pickup cart with no parent key at all is the same", async () => {
    const { shop } = strangerShop()
    shop.carts.get("cart_idegen")!.metadata = {}
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(refused)
  })
})

describe("a cart that is not mixed", () => {
  it("is completed as one order, with no pickup cart", async () => {
    const shop = makeShop([cart("cart_1", [line("l1", "v_eszkoz")])], {})
    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(result).toEqual({ order_ids: ["order_1"], pending_pickup_cart_id: null })
    expect(shop.log).toEqual(["complete cart_1"])
  })

  it("an unknown cart is a not-found error", async () => {
    const shop = makeShop([], {})
    await expect(completeSplitCart("cart_x", shop.ops, config)).rejects.toThrow(
      "was not found"
    )
  })
})

describe("a mixed cart with a code that must not go twice", () => {
  it("the pickup cart gets no promotion call when none of the codes divide", async () => {
    const shop = makeShop(
      [cart("cart_1", [line("l1", "v_eszkoz"), line("l2", "v_korall")], { pickup_promo_codes: [] })],
      { cart_1: ["l2"] }
    )

    await completeSplitCart("cart_1", shop.ops, config)

    expect(shop.log.filter((entry) => entry.startsWith("applyPromotions"))).toEqual([])
  })
})

/**
 * ONE CARD PAYMENT FOR BOTH ORDERS (P4-3c2b). What must fail: the payment
 * started before the lines are split, or for anything but the two carts'
 * sum; the pickup session starting a second transaction; a failed start
 * leaving the lines split; a non-split cart started here; the completion of a
 * shared payment moving lines, moving them back on failure, or making the
 * pickup order pay in the shop.
 */
describe("starting one card payment for a mixed cart", () => {
  const config = CARD

  it("the Stripe lock refuses a mixed cart before anything changes", async () => {
    const shop = vegyes()

    await expect(
      startCardPayment("cart_1", shop.ops, { ...CARD, allowSplit: false })
    ).rejects.toThrow("does not pay a cart with pickup-only items yet")
    expect(shop.log).toEqual([])
    expect(shop.carts.get("cart_1")!.items).toHaveLength(2)
  })

  // a gift card can leave less than a card can pay: no intent, and the cart is not split (card 653aa9cd)
  it("under the card minimum nothing moves and no payment starts", async () => {
    const shop = vegyes()
    shop.ops.cartTotal = async () => 100

    await expect(startCardPayment("cart_1", shop.ops, CARD)).rejects.toThrow("175 Ft alatt")
    expect(shop.log.filter((step) => !step.startsWith("dropCashOnDeliveryFee"))).toEqual([])
    expect(shop.carts.get("cart_1")!.items).toHaveLength(2)
  })

  it("the lock leaves a cart that is not split alone", async () => {
    const plain = makeShop([cart("cart_1", [line("l1", "v_eszkoz")])], {})

    await startCardPayment("cart_1", plain.ops, { ...CARD, allowSplit: false })
    expect(plain.log.at(-1)).toBe(`startPayment cart_1 ${STRIPE} []`)
  })

  /*
    ONE STRIPE PAYMENT FOR BOTH ORDERS (Balázs 2026-10-01). What must fail: the
    Stripe keys not reaching the sessions, the storefront left without the joint
    intent's secret, or a payment method type other than card (Link) asked for.
  */
  it("splits first, then starts one intent for both carts, which the pickup session joins", async () => {
    const shop = vegyes()

    const result = await startCardPayment("cart_1", shop.ops, config)

    // card only, as the deferred card field asks (Apple Pay and Google Pay are card wallets)
    expect(shop.stripeStartData[0].payment_method_types).toEqual(["card"])
    expect(result).toEqual({
      // the storefront confirms the card with the joint intent's secret
      client_secret: "pi_1_secret",
      total: 4950 + 17000,
      shipped_total: 4950,
      pickup_total: 17000,
      pickup_cart_id: "cart_pickup_1",
    })
    expect(shop.log).toEqual([
      "dropCashOnDeliveryFee cart_1",
      "pickupProfileGaps v_korall",
      "createPickupCart cart_1",
      "addLines cart_pickup_1 v_korall",
      "deleteLines cart_1 l2",
      "applyPromotions cart_pickup_1 TAVASZ",
      "setStorePickup cart_pickup_1",
      "recordPickupCodes cart_pickup_1",
      `startPayment cart_1 ${STRIPE} ["stripe_joint"] 21950`,
      `startPayment cart_pickup_1 ${STRIPE} ["stripe_joined"]`,
    ])
  })

  it("a failed start puts the lines back, so the cart is whole again", async () => {
    const shop = vegyes()
    shop.failOn.add(`startPayment cart_pickup_1 ${STRIPE} ["stripe_joined"]`)

    await expect(startCardPayment("cart_1", shop.ops, config)).rejects.toThrow("failed")

    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()).toEqual(["v_eszkoz", "v_korall"])
    expect(shop.carts.get("cart_pickup_1")!.items).toEqual([])
  })

  it("a cart that is not split gets one intent for itself, after its fee is dropped", async () => {
    const plain = makeShop([cart("cart_1", [line("l1", "v_eszkoz")])], {})

    expect(await startCardPayment("cart_1", plain.ops, config)).toEqual({
      client_secret: "pi_1_secret",
      total: 4950,
      shipped_total: 4950,
      pickup_total: 0,
      pickup_cart_id: null,
    })
    expect(plain.log).toEqual(["dropCashOnDeliveryFee cart_1", `startPayment cart_1 ${STRIPE} []`])
    expect(plain.carts.size).toBe(1)
    // card only, like the joint intent: the deferred card field asks for card alone
    expect(plain.stripeStartData[0]).toEqual({ payment_method_types: ["card"] })
  })

  /*
    THE PLAIN SESSION'S SECRET (acrobot 26333; stage 2026-10-05: a plain cart's
    stripe-start answered without one). MI PIROSÍT: ha egy sima munkamenet
    titok nélkül térne vissza; ha a közös munkamenet nem a saját tényeit adná.
  */
  it("a started session gives its share facts, or a plain one its own secret", () => {
    expect(sessionStartFacts({ id: "pi_9", client_secret: "pi_9_secret_z", status: "requires_payment_method" }, "stripe_share")).toEqual({
      clientSecret: "pi_9_secret_z",
    })
    expect(
      sessionStartFacts({ stripe_share: { transactionId: "pi_1", clientSecret: "pi_1_secret" }, client_secret: "x" }, "stripe_share")
    ).toEqual({ transactionId: "pi_1", clientSecret: "pi_1_secret" })
    expect(sessionStartFacts(null, "stripe_share")).toEqual({})
  })

  it("refuses a shop without card payment, and a completed cart, with nothing changed", async () => {
    const shop = vegyes()
    await expect(startCardPayment("cart_1", shop.ops, { ...CARD, providerId: "" })).rejects.toThrow("not configured")

    const done = vegyes()
    done.carts.get("cart_1")!.completed_at = "2026-09-29T20:00:00Z"
    await expect(startCardPayment("cart_1", done.ops, config)).rejects.toThrow("already completed")
    expect([...shop.log, ...done.log]).toEqual([])
  })

  it("started again, it reuses the split and starts a new intent", async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, config)
    shop.log.length = 0

    await startCardPayment("cart_1", shop.ops, config)

    expect(shop.log).toEqual([
      "dropCashOnDeliveryFee cart_1",
      "applyPromotions cart_pickup_1 TAVASZ",
      "recordPickupCodes cart_pickup_1",
      `startPayment cart_1 ${STRIPE} ["stripe_joint"] 21950`,
      `startPayment cart_pickup_1 ${STRIPE} ["stripe_joined"]`,
    ])
    expect(shop.carts.size).toBe(2)
  })
})

describe("completing a split paid together", () => {
  const paid = async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)
    shop.log.length = 0
    return shop
  }

  it("moves nothing, and both orders keep the card payment", async () => {
    const shop = await paid()

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result).toEqual({ order_ids: ["order_1", "order_2"], pending_pickup_cart_id: null })
    expect(shop.log).toEqual([
      `ensurePayment cart_1 ${STRIPE}`,
      "complete cart_1",
      "releaseSharedCodeUses cart_1 cart_pickup_1 shared",
      `ensurePayment cart_pickup_1 ${STRIPE}`,
      "assertDiscounted cart_pickup_1",
      "complete cart_pickup_1",
      "linkOrders order_1 order_2",
    ])
  })

  it("a failed completion moves nothing back: the payment belongs to the two carts as they are", async () => {
    const shop = await paid()
    shop.failOn.add("complete cart_1")

    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow("failed")

    expect(shop.log).toEqual([`ensurePayment cart_1 ${STRIPE}`, "complete cart_1"])
    expect(shop.carts.get("cart_pickup_1")!.items.map((l) => l.variant_id)).toEqual(["v_korall"])
  })

  it("a pickup line added to the shipped cart after the payment started is refused, before anything moves", async () => {
    const shop = await paid()
    shop.carts.get("cart_1")!.items.push(line("l9", "v_korall"))
    shop.split.set("cart_1", ["l9"])

    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow("changed after its shared payment")
    expect(shop.log).toEqual([])
  })

  it("called again after the shipped order, the pickup order also keeps the card payment", async () => {
    const shop = await paid()
    shop.failOn.add("complete cart_pickup_1")
    await completeSplitCart("cart_1", shop.ops, config)
    shop.failOn.clear()
    shop.log.length = 0

    const result = await completeSplitCart("cart_1", shop.ops, config)

    expect(result.order_ids).toHaveLength(2)
    expect(shop.log).toEqual([
      "releaseSharedCodeUses cart_1 cart_pickup_1 shared",
      `ensurePayment cart_pickup_1 ${STRIPE}`,
      "assertDiscounted cart_pickup_1",
      "complete cart_pickup_1",
      "linkOrders order_1 order_2",
    ])
  })
})

/**
 * THE DISCOUNT MAY NOT CHANGE BY SPLITTING (acrobot's decision, 2026-09-29).
 * Measured on stage: an automatic fixed cart-level promotion landed on both
 * carts (635 + 635 instead of 635), a code targeting the pickup item and a
 * minimum-subtotal code landed on neither. What must fail: a split placed or
 * paid with another discount than the whole cart's; the lines left split
 * after the refusal; the refusal without its code (the storefront's sentence
 * hangs on it); a rounding difference refused.
 */
describe("a split that would change the discount", () => {
  // An automatic fixed promotion: 635 on every cart that has lines.
  const automatic = (c: SplitCart) => (c.items.length ? 635 : 0)

  it("is refused before any order, and the lines go back", async () => {
    const shop = vegyes()
    shop.discountOf = automatic

    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(
      "split_discount_changed: the discount changes"
    )

    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()).toEqual(["v_eszkoz", "v_korall"])
    expect(shop.carts.get("cart_pickup_1")!.items).toEqual([])
    expect(shop.log.some((entry) => entry.startsWith("ensurePayment") || entry.startsWith("complete"))).toBe(false)
    expect(shop.warnings.join()).toContain("1270 split, 635 whole")
  })

  it("the shared card payment is not started either", async () => {
    const shop = vegyes()
    shop.discountOf = automatic

    await expect(startCardPayment("cart_1", shop.ops, CARD)).rejects.toThrow(
      "split_discount_changed"
    )
    expect(shop.log.some((entry) => entry.startsWith("startPayment"))).toBe(false)
  })

  it("a discount that is lost by the split is refused the same way", async () => {
    const shop = vegyes()
    // A minimum-subtotal code: only the whole cart (two lines) meets it.
    shop.discountOf = (c) => (c.items.length === 2 ? 1150 : 0)

    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow("split_discount_changed")
  })

  it("a percentage split into two roundings is the same discount", async () => {
    const shop = vegyes()
    // 950 whole; 100 + 849.9999999 split, as measured.
    shop.discountOf = (c) =>
      c.items.length === 2 ? 950 : c.items.some((l) => l.variant_id === "v_korall") ? 849.9999999 : 100

    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(result.order_ids).toHaveLength(2)
  })
})

/**
 * PUTTING A SPLIT BACK AFTER AN UNPAID SHARED PAYMENT (P4-3c3). What must
 * fail: the lines left in the pickup cart after a cancelled payment; a split
 * put back whose payment was not shared (paid in the shop, or not started);
 * a completed cart or pickup cart touched.
 */
describe("putting a split back after its shared payment did not happen", () => {
  const started = async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)
    shop.log.length = 0
    return shop
  }

  it("moves the pickup lines back to the cart, which is whole again", async () => {
    const shop = await started()

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops)).toEqual({ rejoined: true })

    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()).toEqual(["v_eszkoz", "v_korall"])
    expect(shop.carts.get("cart_pickup_1")!.items).toEqual([])
  })

  it("leaves alone a cart that is not split, not paid together, or already completed", async () => {
    const plain = vegyes()
    expect(await rejoinAndClearSharedSplit("cart_1", plain.ops)).toEqual({ rejoined: false })

    const shop = await started()
    shop.carts.get("cart_1")!.shared_payment = false
    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops)).toEqual({ rejoined: false })

    const done = await started()
    done.carts.get("cart_pickup_1")!.completed_at = "2026-09-29T20:00:00Z"
    expect(await rejoinAndClearSharedSplit("cart_1", done.ops)).toEqual({ rejoined: false })

    const shipped = await started()
    shipped.carts.get("cart_1")!.completed_at = "2026-09-29T20:00:00Z"
    expect(await rejoinAndClearSharedSplit("cart_1", shipped.ops)).toEqual({ rejoined: false })

    expect([...shop.log, ...done.log, ...shipped.log].filter((e) => e.startsWith("addLines"))).toEqual([])
  })
})

/**
 * ONE SPLIT AT A TIME PER CART. What must fail: two placements of the same
 * cart at once (a double click) making two pickup carts or a second shipped
 * order; the lock taken on the cart id itself, which Medusa's own completion
 * holds inside the job; the card start or the rejoin running unlocked.
 */
describe("two splits of the same cart at once", () => {
  it("run one after the other: one pickup cart, one pair of orders, both answers the same", async () => {
    const shop = vegyes()

    const [first, second] = await Promise.all([
      completeSplitCart("cart_1", shop.ops, config),
      completeSplitCart("cart_1", shop.ops, config),
    ])

    expect(first).toEqual({ order_ids: ["order_1", "order_2"], pending_pickup_cart_id: null })
    expect(second).toEqual(first)
    expect([...shop.carts.keys()]).toEqual(["cart_1", "cart_pickup_1"])
    expect(shop.log.filter((e) => e.startsWith("createPickupCart"))).toHaveLength(1)
  })

  it("take a key of their own, not the cart id Medusa locks, for every entry", async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)
    await completeSplitCart("cart_1", shop.ops, config)
    // after the orders it changes nothing, but still takes the key
    await rejoinAndClearSharedSplit("cart_1", shop.ops)

    expect(shop.locks).toEqual(["split:cart_1", "split:cart_1", "split:cart_1"])
  })
})

/**
 * THE CUSTOMER CHOSE CARD PAYMENT FOR A MIXED CART. What must fail: an intent
 * started before placement; the cash-on-delivery fee or the old session left
 * on the cart, so the review shows the wrong amount; a completed cart touched.
 */
describe("choosing card payment", () => {
  it("drops the old session and the fee, and starts nothing", async () => {
    const shop = vegyes()

    await chooseCardPayment("cart_1", shop.ops)

    expect(shop.log).toEqual(["clearPayment cart_1", "dropCashOnDeliveryFee cart_1"])
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBeNull()
    expect(shop.locks).toEqual(["split:cart_1"])
  })

  it("refuses a completed cart", async () => {
    const shop = vegyes()
    shop.carts.get("cart_1")!.completed_at = "2026-09-29T20:00:00Z"
    await expect(chooseCardPayment("cart_1", shop.ops)).rejects.toThrow("already completed")
    expect(shop.log).toEqual([])
  })
})

/**
 * A SHARED STRIPE PAYMENT THAT DID NOT HAPPEN (Balázs 2026-10-01). What must
 * fail: the lines left split, a session left on either cart (the joint one
 * would keep a hold on the card), or a cart that is not shared touched.
 */
/*
  A PLACEMENT REFUSED AFTER THE CARD WAS CONFIRMED (card 2dbd6e5f, measured on the test shop 2026-12-26: the hold stayed, no
  order, the pickup item gone from the cart). The storefront releases it here, while the Stripe webhook may be placing the same
  cart: its completion (`completeCartWorkflow`) runs under the cart's own lock, not the split's.
*/
describe("releasing a confirmed hold against the webhook's completion", () => {
  const confirmed = async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)
    shop.log.length = 0
    return shop
  }
  // what Medusa does on the webhook: under the cart's lock, the cart is completed if it still has a payment
  const webhook = (shop: Shop) => shop.ops.withCartLock("cart_1", () => shop.ops.complete("cart_1")).catch(() => null)

  it("webhook first: the order stays, nothing is released or moved, and the order's id comes back", async () => {
    const shop = await confirmed()
    await webhook(shop)

    const result = await rejoinAndClearSharedSplit("cart_1", shop.ops)

    expect(result).toEqual({ rejoined: false, order_id: "order_1" })
    expect(shop.log).toEqual(["complete cart_1"])
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBe(STRIPE)
  })

  it("release first: the webhook finds no payment and makes no order", async () => {
    const shop = await confirmed()

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops)).toEqual({ rejoined: true })
    await webhook(shop)

    expect(shop.carts.get("cart_1")!.order_id).toBeNull()
    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()).toEqual(["v_eszkoz", "v_korall"])
  })

  it("webhook while the hold is being released: it waits, then makes no order", async () => {
    const shop = await confirmed()
    const clear = shop.ops.clearPayment
    let late: Promise<unknown> | null = null
    shop.ops.clearPayment = async (id) => {
      late ??= webhook(shop)
      await new Promise((resolve) => setTimeout(resolve, 0))
      await clear(id)
    }

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops)).toEqual({ rejoined: true })
    await late

    expect(shop.carts.get("cart_1")!.order_id).toBeNull()
  })

  it("webhook already completing: the release waits for it and then leaves the order alone", async () => {
    const shop = await confirmed()
    const complete = shop.ops.complete
    shop.ops.complete = async (id) => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      return complete(id)
    }
    const running = webhook(shop)

    const result = await rejoinAndClearSharedSplit("cart_1", shop.ops)
    await running

    expect(result).toEqual({ rejoined: false, order_id: "order_1" })
    expect(shop.log.filter((e) => e.startsWith("clearPayment") || e.startsWith("addLines"))).toEqual([])
  })

  // Medusa's session deletion swallows a failed cancel at Stripe and keeps the session: that is not a release
  it("the hold that could not be released moves nothing and says so", async () => {
    const shop = await confirmed()
    shop.ops.clearPayment = async (id) => {
      shop.log.push(`clearPayment ${id}`)
    }

    await expect(rejoinAndClearSharedSplit("cart_1", shop.ops)).rejects.toThrow("could not be released")

    expect(shop.log).toEqual(["clearPayment cart_1"])
  })
})

describe("rejoinAndClearSharedSplit", () => {
  it("puts the lines back and drops both carts' payment sessions", async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)
    shop.log.length = 0

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops)).toEqual({ rejoined: true })
    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()).toEqual(["v_eszkoz", "v_korall"])
    expect(shop.log.filter((entry) => entry.startsWith("clearPayment"))).toEqual([
      "clearPayment cart_1",
      "clearPayment cart_pickup_1",
    ])
  })

  it("a cart that is not split, or not shared, is left alone", async () => {
    const plain = makeShop([cart("cart_1", [line("l1", "v_eszkoz")])], {})
    expect(await rejoinAndClearSharedSplit("cart_1", plain.ops)).toEqual({ rejoined: false })
    expect(plain.log.filter((entry) => !entry.startsWith("lock"))).toEqual([])
  })
})

/**
 * THE PICKUP CART CARRIES THE ÁSZF ACCEPTANCE (card 4a2b252d). MI PIROSÍT: ha
 * a bolti kosár (és így az élő állatos rendelés) a rekord nélkül készülne; ha
 * más metaadat is átszivárogna a szülőről; ha rekord nélkül kitalált kulcs
 * keletkezne.
 */
describe("the pickup cart's metadata", () => {
  const rekord = { idopont: "2026-10-05T13:30:00.000Z", verzio: "fogyasztobarat-X", dokumentum: "https://x" }

  it("carries the parent's ÁSZF record, and only that", () => {
    expect(
      pickupCartMetadata("cart_1", { aszf_elfogadas: rekord, acropora_pickup_cart_id: "cart_2", egyeb: 1 })
    ).toEqual({ acropora_parent_cart_id: "cart_1", aszf_elfogadas: rekord })
  })

  it("without a record, only the parent's id", () => {
    expect(pickupCartMetadata("cart_1", null)).toEqual({ acropora_parent_cart_id: "cart_1" })
    expect(pickupCartMetadata("cart_1", { egyeb: 1 })).toEqual({ acropora_parent_cart_id: "cart_1" })
  })

  it("carries the language the customer ordered in, when it is one we know", () => {
    expect(pickupCartMetadata("cart_1", { storefront_locale: "en", egyeb: 1 })).toEqual({
      acropora_parent_cart_id: "cart_1",
      storefront_locale: "en",
    })
    expect(pickupCartMetadata("cart_1", { storefront_locale: "de" })).toEqual({ acropora_parent_cart_id: "cart_1" })
  })
})

/**
 * THE ORDER OF order_ids IS A CONTRACT (barracuda, #869 review). The storefront keeps the ids in this order in its signed
 * view cookie, and the confirmation page takes the first as the shipped order and the second as the pickup one (`sutiPar`).
 * What must fail: a two-order answer whose first id is not the shipped (parent) cart's order, in any branch that gives two.
 * The ids are mapped back to the carts that made them, so the fake's own numbering cannot pass for the order.
 */
describe("the order of order_ids: the shipped order first, the pickup one second", () => {
  const cartsOf = (shop: ReturnType<typeof vegyes>, ids: string[]) =>
    ids.map((id) => [...shop.carts.values()].find((c) => c.order_id === id)?.id ?? null)

  it("the first completion", async () => {
    const shop = vegyes()
    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(cartsOf(shop, result.order_ids)).toEqual(["cart_1", "cart_pickup_1"])
  })

  it("the pickup finished on a second call", async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_pickup_1")
    await completeSplitCart("cart_1", shop.ops, config)
    shop.failOn.clear()
    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(cartsOf(shop, result.order_ids)).toEqual(["cart_1", "cart_pickup_1"])
  })

  it("a call after both orders exist", async () => {
    const shop = vegyes()
    await completeSplitCart("cart_1", shop.ops, config)
    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(cartsOf(shop, result.order_ids)).toEqual(["cart_1", "cart_pickup_1"])
  })

  it("a split paid together by card", async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)
    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(cartsOf(shop, result.order_ids)).toEqual(["cart_1", "cart_pickup_1"])
  })
})

/**
 * THE PRICES ARE CHECKED WHEN THE ORDER IS PLACED (card ae3b5c4d; measured 2026-12-21: order #292 was placed at a sale price that had ended
 * 32 seconds before). What must fail: an order placed on a cart whose prices moved (the order made, or the lines split, before the
 * refusal); a card payment started on moved prices (the intent or the hold exists for the old total); a cart whose prices did not move
 * refused or re-priced twice; a confirmed card session dropped by the placement's own re-check.
 */
describe("the prices at the moment of placing", () => {
  const plain = () => makeShop([cart("cart_1", [line("l1", "v_eszkoz")])], {})

  it("a cart whose prices moved is NOT placed: the refusal comes first, nothing is made", async () => {
    const shop = plain()
    shop.priceMoved.add("cart_1")
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.repriced).toEqual(["cart_1"])
    expect(shop.log).toEqual([])
    expect(shop.carts.get("cart_1")!.completed_at).toBeNull()
  })

  it("a cart whose prices did not move is placed as before, after exactly one re-check", async () => {
    const shop = plain()
    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(result.order_ids).toHaveLength(1)
    expect(shop.repriced).toEqual(["cart_1"])
    expect(shop.log).toContain("complete cart_1")
  })

  it("a MIXED cart is refused before any split: no pickup cart, no moved line", async () => {
    const shop = vegyes()
    shop.priceMoved.add("cart_1")
    await expect(completeSplitCart("cart_1", shop.ops, config)).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.log).toEqual([])
    expect(shop.carts.size).toBe(1)
  })

  it("a cart paid by a confirmed card is not re-priced here (the card start checked it; a refresh would drop the confirmed session)", async () => {
    const shop = makeShop([cart("cart_1", [line("l1", "v_eszkoz")], { payment_provider_id: STRIPE })], {})
    shop.priceMoved.add("cart_1")
    const result = await completeSplitCart("cart_1", shop.ops, config)
    expect(result.order_ids).toHaveLength(1)
    expect(shop.repriced).toEqual([])
  })

  it("a repeated call on an already placed cart finds its order and checks nothing", async () => {
    const shop = plain()
    await completeSplitCart("cart_1", shop.ops, config)
    shop.repriced.length = 0
    shop.priceMoved.add("cart_1")
    const again = await completeSplitCart("cart_1", shop.ops, config)
    expect(again.order_ids).toHaveLength(1)
    expect(shop.repriced).toEqual([])
  })

  it("the card payment is re-priced BEFORE the intent starts: moved prices stop it with no session started", async () => {
    const shop = plain()
    shop.priceMoved.add("cart_1")
    await expect(startCardPayment("cart_1", shop.ops, CARD)).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.repriced).toEqual(["cart_1"])
    expect(shop.log.filter((entry) => entry.startsWith("startPayment"))).toEqual([])
  })

  it("the card payment on unmoved prices starts as before, after the re-check", async () => {
    const shop = plain()
    const started = await startCardPayment("cart_1", shop.ops, CARD)
    expect(started.client_secret).toBeTruthy()
    expect(shop.repriced).toEqual(["cart_1"])
    expect(shop.log.findIndex((entry) => entry.startsWith("startPayment"))).toBeGreaterThanOrEqual(0)
  })
})

/**
 * THE CUSTOMER PAYS WHAT THE PAGE SHOWED (card 6007ea6d; measured 2026-12-31: a page showing 59 980 Ft held 89 970 Ft, because the cart
 * had changed on another device). What must fail: a payment started, a line moved or an order made for another total than the page's; a
 * page that does not say its total let through to the card; a page showing the right total refused.
 */
describe("the total the page showed", () => {
  const plain = () => makeShop([cart("cart_1", [line("l1", "v_eszkoz")])], {})

  it.each([
    ["less than the cart costs now", 4000],
    ["more than the cart costs now", 9900],
    ["not said at all", null],
  ])("the card is not touched when the page's total is %s", async (_name, seenTotal) => {
    const shop = plain()
    await expect(startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.log).toEqual(["dropCashOnDeliveryFee cart_1"])
  })

  it("a mixed cart is stopped before it is split, and starts for both halves together", async () => {
    const shop = vegyes()
    await expect(startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 4950 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.carts.size).toBe(1)
    expect(shop.log).toEqual(["dropCashOnDeliveryFee cart_1"])

    expect((await startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 21950 })).total).toBe(21950)
    // again, now that it is split: the page still shows the whole cart
    expect((await startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 21950 })).total).toBe(21950)
  })

  it("a split that changes what is paid starts nothing, and the lines go back", async () => {
    const shop = vegyes()
    const real = shop.ops.cartTotal
    shop.ops.cartTotal = async (id) => (await real(id)) + (shop.carts.size > 1 && id === "cart_1" ? 3500 : 0)

    await expect(startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 21950 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.log.filter((entry) => entry.startsWith("startPayment"))).toEqual([])
    expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()).toEqual(["v_eszkoz", "v_korall"])
  })

  it("an order without a card is not made for another total either, and is made for the right one", async () => {
    const shop = plain()
    await expect(completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 4000 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.log).toEqual([])

    expect((await completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 4950 })).order_ids).toHaveLength(1)
  })

  it("a mixed cart without a card is compared whole, before it is split and after", async () => {
    const shop = vegyes()
    await expect(completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 4950 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
    expect(shop.carts.size).toBe(1)

    // the lines cannot come back: the cart stays split, and the next press is for both halves
    shop.failOn.add("complete cart_1")
    shop.failOn.add("addLines cart_1 v_korall")
    await completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 21950 }).catch(() => undefined)
    shop.failOn.clear()
    expect(shop.carts.get("cart_pickup_1")!.items).toHaveLength(1)
    expect((await completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 21950 })).order_ids).toHaveLength(2)
  })

  describe("a split left over from a placement whose lines could not go back either", () => {
    /** The shipped half stands alone in the cart the page shows; the pickup half is on the linked cart. */
    const leftOver = async () => {
      const shop = vegyes()
      shop.failOn.add("complete cart_1")
      shop.failOn.add("addLines cart_1 v_korall")
      await completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 21950 }).catch(() => undefined)
      shop.failOn.clear()
      shop.log.length = 0
      expect(shop.carts.get("cart_1")!.items.map((l) => l.variant_id)).toEqual(["v_eszkoz"])
      return shop
    }
    const whole = (shop: Shop) => [
      shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort(),
      shop.carts.get("cart_pickup_1")!.items.length,
    ]

    it("the page that shows one half gets the whole cart back, nothing is placed, and the next press places both", async () => {
      const shop = await leftOver()
      await expect(completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 4950 })).rejects.toThrow("pickup_lines_back")
      expect(whole(shop)).toEqual([["v_eszkoz", "v_korall"], 0])
      expect(shop.log.filter((entry) => entry.startsWith("complete"))).toEqual([])

      await shop.ops.ensurePayment("cart_1", COD)
      expect((await completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 21950 })).order_ids).toHaveLength(2)
    })

    it("a card start does the same, holds nothing, and starts for both on the next press", async () => {
      const shop = await leftOver()
      await expect(startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 4950 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
      expect(whole(shop)).toEqual([["v_eszkoz", "v_korall"], 0])
      expect(shop.log.filter((entry) => entry.startsWith("startPayment"))).toEqual([])

      expect((await startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 21950 })).total).toBe(21950)
    })

    it("lines that cannot come back this time either place nothing, and the press after that is for the whole cart", async () => {
      const shop = await leftOver()
      shop.failOn.add("addLines cart_1 v_korall")
      await expect(completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 4950 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
      expect(shop.warnings).toEqual([expect.stringMatching(/cart_1 \(pickup cart cart_pickup_1\) could not be undone: addLines/)])
      expect(shop.log.filter((entry) => entry.startsWith("complete"))).toEqual([])
      shop.failOn.clear()
      await expect(completeSplitCart("cart_1", shop.ops, { ...config, seenTotal: 4950 })).rejects.toThrow("pickup_lines_back")
      expect(whole(shop)).toEqual([["v_eszkoz", "v_korall"], 0])
    })

    it("a pickup half that still carries a shared payment is left to its own way back", async () => {
      const shop = await leftOver()
      shop.carts.get("cart_pickup_1")!.shared_payment = true
      await expect(startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 4950 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
      expect(whole(shop)).toEqual([["v_eszkoz"], 1])
    })

    it("the split of a live shared payment is not touched by a page with another total", async () => {
      const shop = vegyes()
      await startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 21950 })
      shop.log.length = 0
      await expect(startCardPayment("cart_1", shop.ops, { ...CARD, seenTotal: 4950 })).rejects.toThrow(CART_PRICE_CHANGED_CODE)
      expect(shop.carts.get("cart_pickup_1")!.items).toHaveLength(1)
      expect(shop.log).toEqual(["dropCashOnDeliveryFee cart_1"])
    })
  })

  it("a confirmed card, and a call nobody pressed a button for, are placed without the comparison", async () => {
    const held = makeShop([cart("cart_1", [line("l1", "v_eszkoz")], { payment_provider_id: STRIPE })], {})
    expect((await completeSplitCart("cart_1", held.ops, { ...config, seenTotal: 1 })).order_ids).toHaveLength(1)

    const nobody = plain()
    expect((await completeSplitCart("cart_1", nobody.ops, config)).order_ids).toHaveLength(1)
  })
})

// card 44a49325: a canceled shipped order gets no pickup order, whichever side comes first
describe("the shipped order canceled while the pickup order is missing", () => {
  const stuckShop = async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_pickup_1")
    await completeSplitCart("cart_1", shop.ops, config)
    shop.failOn.clear()
    shop.log.length = 0
    return shop
  }
  const ordersOf = async (shop: Awaited<ReturnType<typeof stuckShop>>) =>
    (await completeSplitCart("cart_1", shop.ops, config)).order_ids

  it("control: without a cancel the next run makes it", async () => {
    expect(await ordersOf(await stuckShop())).toHaveLength(2)
  })

  it.each([
    ["the order is canceled", { order_canceled: true }],
    ["the cancel was just let through", { metadata: { [PARENT_CANCEL_METADATA_KEY]: new Date().toISOString() } }],
  ])("makes none when %s", async (_name, over) => {
    const shop = await stuckShop()
    const main = shop.carts.get("cart_1")!
    Object.assign(main, over, { metadata: { ...main.metadata, ...("metadata" in over ? over.metadata : {}) } })
    expect(await ordersOf(shop)).toEqual([main.order_id])
    expect(shop.carts.get("cart_pickup_1")!.completed_at).toBeFalsy()
    expect(shop.log.filter((entry) => entry.startsWith("complete "))).toEqual([])
  })

  it("a retry that waits for the cancel's checks sees the mark", async () => {
    const shop = await stuckShop()
    let release = () => {}
    const cancel = shop.ops.withLock("cart_1", async () => {
      await new Promise<void>((resolve) => (release = resolve))
      const main = shop.carts.get("cart_1")!
      main.metadata = { ...main.metadata, [PARENT_CANCEL_METADATA_KEY]: new Date().toISOString() }
    })
    const retry = ordersOf(shop)
    await new Promise((resolve) => setImmediate(resolve))
    release()
    await cancel
    expect(await retry).toHaveLength(1)
  })
})

// card 9162016f: a cart that shares nothing keeps no hold either, when the refused placement asks
describe("releasing the confirmed hold of a plain cart", () => {
  const OWN = { providerIds: [STRIPE] }
  const plain = (provider: string = STRIPE) =>
    makeShop([cart("cart_1", [line("l1", "v_eszkoz")], { payment_provider_id: provider })], {})
  const webhook = (shop: Shop) =>
    shop.ops.withCartLock("cart_1", () => shop.ops.complete("cart_1")).catch(() => null)

  it("releases it, and the webhook after it makes no order", async () => {
    const shop = plain()

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops, OWN)).toEqual({ rejoined: false, released: true })
    await webhook(shop)

    expect(shop.carts.get("cart_1")!.payment_provider_id).toBeNull()
    expect(shop.carts.get("cart_1")!.order_id).toBeNull()
    expect(shop.log.filter((entry) => entry.startsWith("clearPayment"))).toEqual(["clearPayment cart_1"])
  })

  it("webhook first: the order stays and nothing is released", async () => {
    const shop = plain()
    await webhook(shop)

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops, OWN)).toEqual({ rejoined: false, order_id: "order_1" })
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBe(STRIPE)
  })

  it.each([
    ["without being asked", STRIPE, undefined],
    ["for a payment that is no card", COD, OWN],
  ])("leaves the session alone %s", async (_name, provider, own) => {
    const shop = plain(provider)

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops, own)).toEqual({ rejoined: false })
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBe(provider)
  })

  it("says so when the hold could not be released", async () => {
    const shop = plain()
    shop.ops.clearPayment = async () => {}

    await expect(rejoinAndClearSharedSplit("cart_1", shop.ops, OWN)).rejects.toThrow("could not be released")
  })
})

// a pickup cart is finished through its parent only (barracuda on #1278)
describe("completing by the pickup cart's own id", () => {
  it("is refused, and nothing is placed or moved", async () => {
    const shop = vegyes()
    shop.failOn.add("complete cart_pickup_1")
    await completeSplitCart("cart_1", shop.ops, config)
    shop.failOn.clear()
    shop.log.length = 0

    await expect(completeSplitCart("cart_pickup_1", shop.ops, config)).rejects.toThrow("önmagában nem adható le")

    expect(shop.log).toEqual([])
    expect(shop.carts.get("cart_pickup_1")!.completed_at).toBeFalsy()
  })
})

// card b3ac8a37: the 3-D Secure return places for the confirmed intent only, read under the split's lock
describe("a placement that names the confirmed payment", () => {
  const plain = (over: Partial<Parameters<typeof cart>[2]> = {}) =>
    makeShop(
      [cart("cart_1", [line("l1", "v_eszkoz")], { payment_provider_id: STRIPE, payment_intent_id: "pi_1", ...over })],
      {}
    )
  const onlineCard = { ...config, onlineCardProviderIds: [STRIPE] }

  it("places it when the cart still has that intent", async () => {
    const shop = plain()
    expect((await completeSplitCart("cart_1", shop.ops, onlineCard, { paymentIntent: "pi_1" })).order_ids).toHaveLength(1)
  })

  it.each([
    ["another way to pay was chosen", { payment_provider_id: COD, payment_intent_id: null }],
    ["another card intent", { payment_intent_id: "pi_2" }],
    ["no payment at all", { payment_provider_id: null, payment_intent_id: null }],
  ])("places nothing: %s", async (_name, over) => {
    const shop = plain(over)

    await expect(completeSplitCart("cart_1", shop.ops, onlineCard, { paymentIntent: "pi_1" })).rejects.toThrow(
      "payment_changed"
    )

    expect(shop.log).toEqual([])
    expect(shop.carts.get("cart_1")!.order_id).toBeNull()
  })

  it("an already placed cart is answered with its order, whatever the call names", async () => {
    const shop = plain()
    const first = await completeSplitCart("cart_1", shop.ops, onlineCard)

    expect(await completeSplitCart("cart_1", shop.ops, onlineCard, { paymentIntent: "pi_2" })).toEqual(first)
  })
})

// t-20261226-vegyes-vissza: back from the bank page of a shared card payment the cart stays split
describe("a shared payment left at the bank, then another way to pay", () => {
  const onlineCard = { ...config, onlineCardProviderIds: [STRIPE] }
  /** The split made and shared, then the shipped session replaced (Medusa's payment-sessions route, unaware of the split). */
  const leftAtTheBank = async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)
    const shipped = shop.carts.get("cart_1")!
    shipped.payment_provider_id = COD
    shipped.payment_intent_id = null
    shipped.shared_payment = false
    shop.log.length = 0
    return shop
  }
  const lines = (shop: Shop) => shop.carts.get("cart_1")!.items.map((l) => l.variant_id).sort()

  it("the completion places nothing: the pickup lines come back first", async () => {
    const shop = await leftAtTheBank()

    await expect(completeSplitCart("cart_1", shop.ops, onlineCard)).rejects.toThrow("pickup_lines_back")

    expect(shop.carts.get("cart_1")!.order_id).toBeNull()
    expect(lines(shop)).toEqual(["v_eszkoz", "v_korall"])
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBe(COD)
  })

  it("and placed again it is two orders, the whole cart", async () => {
    const shop = await leftAtTheBank()
    await completeSplitCart("cart_1", shop.ops, onlineCard).catch(() => undefined)

    expect((await completeSplitCart("cart_1", shop.ops, onlineCard)).order_ids).toHaveLength(2)
  })

  it("the rejoin brings them back too, and leaves the chosen payment", async () => {
    const shop = await leftAtTheBank()

    expect(await rejoinAndClearSharedSplit("cart_1", shop.ops)).toEqual({ rejoined: true })

    expect(lines(shop)).toEqual(["v_eszkoz", "v_korall"])
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBe(COD)
  })

  it("card again (card-choose) shows the whole cart before the button", async () => {
    const shop = vegyes()
    await startCardPayment("cart_1", shop.ops, CARD)

    await chooseCardPayment("cart_1", shop.ops)

    expect(lines(shop)).toEqual(["v_eszkoz", "v_korall"])
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBeNull()
  })
})

// card 9162016f: the webhook's completion holds the cart's lock, and card-choose must not take the payment from under it
describe("card-choose against a running completion", () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve))
  const plain = () =>
    makeShop([cart("cart_1", [line("l1", "v_eszkoz")], { payment_provider_id: STRIPE, payment_intent_id: "pi_1" })], {})

  it("waits for it, and drops nothing from a cart that became an order", async () => {
    const shop = plain()
    let finish: () => void = () => {}
    const gate = new Promise<void>((resolve) => (finish = resolve))
    const running = shop.ops.withCartLock("cart_1", async () => {
      await gate
      return shop.ops.complete("cart_1")
    })

    const refused = expect(chooseCardPayment("cart_1", shop.ops)).rejects.toThrow("already completed")
    await flush()
    expect(shop.log).toEqual([])

    finish()
    await running
    await refused
    expect(shop.log).toEqual(["complete cart_1"])
    expect(shop.carts.get("cart_1")!.payment_provider_id).toBe(STRIPE)
  })

  // the gap the rejoin before it does not cover: the webhook starts after card-choose has read the cart
  it("a completion starting after the read runs only once the payment is dropped", async () => {
    const shop = plain()
    const load = shop.ops.loadCart
    let reads = 0
    let running: Promise<unknown> = Promise.resolve()
    shop.ops.loadCart = async (id) => {
      const found = await load(id)
      // the second read is card-choose's own, after the rejoin's
      if (++reads === 2) {
        running = shop.ops.withCartLock("cart_1", () => shop.ops.complete("cart_1")).catch(() => null)
        await flush()
      }
      return found
    }

    await chooseCardPayment("cart_1", shop.ops)
    await running

    expect(shop.log.indexOf("clearPayment cart_1")).toBeGreaterThanOrEqual(0)
    expect(shop.log.indexOf("clearPayment cart_1")).toBeLessThan(shop.log.indexOf("complete cart_1"))
  })

  // Medusa's line workflows take the cart's lock themselves: dropping the fee inside it would never get it
  it("drops the fee outside the cart's lock", async () => {
    const shop = plain()
    let dropped = false
    shop.ops.dropCashOnDeliveryFee = (id) =>
      shop.ops.withCartLock(id, async () => {
        dropped = true
      })

    await chooseCardPayment("cart_1", shop.ops)

    expect(dropped).toBe(true)
  }, 1000)
})
