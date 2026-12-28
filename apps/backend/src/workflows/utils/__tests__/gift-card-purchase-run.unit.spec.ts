import type { GiftCardPurchaseRecord, GiftCardPurchaseState } from "../../../modules/gift-card/service"
import {
  addMonths,
  GIFT_CARD_CAPTURE_MAX_ATTEMPTS,
  GIFT_CARD_ISSUE_CLAIM_MS,
  giftCardCodeMailKey,
  giftCardPurchasedMailKey,
  purchaseOf,
  runGiftCardPurchases,
  type GiftCardOrder,
  type GiftCardPurchaseRow,
  type GiftCardRunOperations,
} from "../gift-card-purchase-run"
import type { PlainCaptureResult } from "../plain-stripe-capture"
import type { MailToSend } from "../webshop-mail/prepare"

/*
  A BOUGHT GIFT CARD, FROM ITS ORDER TO THE MAILBOX (card fc2b3d19, slice S2). MI PIROSÍT:
  - a kártya a pénz levonása előtt, vagy a küldés ideje előtt születik; törölt rendelésre is;
  - a kód a vevő visszaigazolásába vagy az értesítésbe is bekerül;
  - egy el nem ment kódlevél után a kártya élve marad (senki nem tudja a kódját), vagy a sor nem kap új próbát;
  - egy ELMENT levél dobása után a kártyát letiltjuk (a címzett halott kódot kapna);
  - egy elakadt kiadást (összeomlás a kártya és a levél között) senki nem vesz fel újra, vagy egy friss kiadást elvesz egy második futás;
  - a levonás elutasítása végtelenül ismétlődik, vagy egy törölt rendelés levonás nélkül is kártyát ad;
  - kikapcsolt levélcsatornán kártya születik.
*/

const T0 = new Date("2026-12-12T20:00:00.000Z")

const ORDER: GiftCardOrder = {
  order_id: "order_gc1",
  display_id: 501,
  email: "Vevo@Example.test",
  created_at: T0,
  purchase: {
    design_id: "karacsony",
    amount: 10_000,
    message: "Boldog karácsonyt!",
    from_name: "Anna",
    recipient_email: "cimzett@example.test",
    to_self: false,
    send_at: null,
  },
}

type World = {
  now: Date
  orders: GiftCardOrder[]
  rows: (GiftCardPurchaseRow & { captured_at?: Date | null; sent_at?: Date | null; last_error?: string | null })[]
  cards: { id: string; code: string; status: "active" | "disabled" }[]
  mails: MailToSend[]
  delivered: Set<string>
  capture: (orderId: string) => Promise<PlainCaptureResult>
  sendFails: (mail: MailToSend) => "ok" | "throw" | "throw_after_delivery"
  canceled: Set<string>
  locales: Record<string, "hu" | "en">
  mailOn: boolean
  captureAllowed: boolean
  images: Record<string, string>
}

const world = (over: Partial<World> = {}): World => ({
  now: T0,
  orders: [ORDER],
  rows: [],
  cards: [],
  mails: [],
  delivered: new Set(),
  capture: async () => ({ captured: true, amount: 10_000 }),
  sendFails: () => "ok",
  canceled: new Set(),
  locales: {},
  mailOn: true,
  captureAllowed: true,
  images: {},
  ...over,
})

let cardSeq = 0
const opsOf = (w: World): GiftCardRunOperations => ({
  newOrders: async () => w.orders.filter((order) => !w.rows.some((row) => row.order_id === order.order_id)),
  record: async (input: GiftCardPurchaseRecord) => {
    if (w.rows.some((row) => row.order_id === input.order_id)) return false
    w.rows.push({
      id: `gcpur_${w.rows.length + 1}`,
      state: "placed",
      gift_card_id: null,
      issued_at: null,
      confirmed_at: null,
      notified_at: null,
      attempts: 0,
      next_attempt_at: null,
      ...input,
    })
    return true
  },
  open: async () =>
    w.rows
      .filter(
        (row) =>
          ["placed", "paid", "issuing"].includes(row.state) ||
          (row.state === "sent" && (!row.confirmed_at || (!row.notified_at && !row.to_self)))
      )
      .map((row) => ({ ...row })),
  capture: (orderId) => w.capture(orderId),
  orderLocale: async (orderId) => w.locales[orderId] ?? "hu",
  orderCanceled: async (orderId) => w.canceled.has(orderId),
  step: async ({ id, from, to, patch }) => {
    const row = w.rows.find((candidate) => candidate.id === id)
    if (!row || row.state !== from) return false
    Object.assign(row, patch ?? {}, { state: to })
    return true
  },
  issue: async ({ id, now }) => {
    const row = w.rows.find((candidate) => candidate.id === id)
    if (!row || row.state !== "paid") return null
    const card = { id: `gcard_${++cardSeq}`, code: `CODE-${cardSeq}-ABCD-EFGH`, status: "active" as const }
    w.cards.push(card)
    Object.assign(row, { state: "issuing", issued_at: now, gift_card_id: card.id })
    return { gift_card_id: card.id, code: card.code, code_last4: "EFGH" }
  },
  designImage: async (designId) => w.images[designId] ?? null,
  disableCard: async (id) => {
    w.cards.find((card) => card.id === id)!.status = "disabled"
  },
  mailDelivered: async (key) => w.delivered.has(key),
  send: async (mail) => {
    const outcome = w.sendFails(mail)
    if (outcome === "throw") throw new Error("smtp 421 try later")
    w.mails.push(mail)
    w.delivered.add(mail.idempotency_key)
    if (outcome === "throw_after_delivery") throw new Error("timeout after send")
  },
  mailOn: w.mailOn,
  captureAllowed: w.captureAllowed,
  shopUrl: "https://shop-staging.acropora.hu",
  now: () => w.now,
})

const run = (w: World) => runGiftCardPurchases(opsOf(w))
const state = (w: World): GiftCardPurchaseState => w.rows[0]!.state
const later = (w: World, ms: number) => {
  w.now = new Date(w.now.getTime() + ms)
}
const HOUR = 60 * 60 * 1000

describe("a gift card bought in the shop, sent at once", () => {
  it("one run: recorded, captured, confirmed, issued, mailed, the buyer told; the code only in its own mail", async () => {
    const w = world()
    const report = await run(w)
    expect(report).toMatchObject({ recorded: 1, captured: 1, sent: 1, failed: [] })
    expect(state(w)).toBe("sent")
    expect(w.rows[0]).toMatchObject({ buyer_email: "vevo@example.test", recipient_email: "cimzett@example.test" })
    expect(w.mails.map((mail) => [mail.template, mail.to])).toEqual([
      ["gift-card-purchased", "vevo@example.test"],
      ["gift-card-code", "cimzett@example.test"],
      ["gift-card-delivered", "vevo@example.test"],
    ])
    const code = w.cards[0]!.code
    expect(w.mails[1]!.content.text).toContain(code)
    expect(w.mails[1]!.content.html).toContain(code)
    for (const mail of [w.mails[0]!, w.mails[2]!]) {
      expect(mail.content.text).not.toContain(code)
      expect(mail.content.html).not.toContain(code)
    }
    // no render facts: the code never enters the outbox
    expect(w.mails.every((mail) => mail.render === undefined)).toBe(true)
    expect(w.mails[1]!.idempotency_key).toBe(giftCardCodeMailKey(w.cards[0]!.id))
    // a second run finds nothing to do
    const again = await run(w)
    expect(again).toMatchObject({ recorded: 0, captured: 0, sent: 0, failed: [] })
    expect(w.mails).toHaveLength(3)
    expect(w.cards).toHaveLength(1)
  })

  it("the code mail shows the design's picture when it has one (S3), and none otherwise", async () => {
    const w = world({ images: { karacsony: "https://shop-staging.acropora.hu/images/karacsony.png" } })
    await run(w)
    expect(w.mails[1]!.content.html).toContain('<img src="https://shop-staging.acropora.hu/images/karacsony.png"')
    const masik = world({ images: { korall: "https://shop-staging.acropora.hu/images/korall.png" } })
    await run(masik)
    expect(masik.mails[1]!.content.html).not.toContain("<img")
  })

  it("to self: the code goes to the buyer, and no notice follows", async () => {
    const w = world({
      orders: [{ ...ORDER, purchase: { ...(ORDER.purchase as object), recipient_email: null, to_self: true } }],
    })
    await run(w)
    expect(state(w)).toBe("sent")
    expect(w.mails.map((mail) => [mail.template, mail.to])).toEqual([
      ["gift-card-purchased", "vevo@example.test"],
      ["gift-card-code", "vevo@example.test"],
    ])
  })
})

describe("a gift card sent later", () => {
  it("paid and confirmed at once; the card is born only at its time", async () => {
    const sendAt = new Date(T0.getTime() + 48 * HOUR)
    const w = world({ orders: [{ ...ORDER, purchase: { ...(ORDER.purchase as object), send_at: sendAt.toISOString() } }] })
    await run(w)
    expect(state(w)).toBe("paid")
    expect(w.cards).toHaveLength(0)
    expect(w.mails.map((mail) => mail.template)).toEqual(["gift-card-purchased"])
    expect(w.mails[0]!.content.text).toContain("órakor")
    later(w, 47 * HOUR)
    await run(w)
    expect(w.cards).toHaveLength(0)
    later(w, HOUR)
    await run(w)
    expect(state(w)).toBe("sent")
    expect(w.cards).toHaveLength(1)
    expect(w.mails.map((mail) => mail.template)).toEqual(["gift-card-purchased", "gift-card-code", "gift-card-delivered"])
  })

  it("an order canceled before its time gets no card", async () => {
    const sendAt = new Date(T0.getTime() + 24 * HOUR)
    const w = world({ orders: [{ ...ORDER, purchase: { ...(ORDER.purchase as object), send_at: sendAt.toISOString() } }] })
    await run(w)
    w.canceled.add("order_gc1")
    later(w, 24 * HOUR)
    const report = await run(w)
    expect(state(w)).toBe("void")
    expect(report.voided).toEqual([w.rows[0]!.id])
    expect(w.cards).toHaveLength(0)
  })
})

describe("the capture", () => {
  it("refused: tried again later, then given up and reported", async () => {
    const w = world({ capture: async () => Promise.reject(new Error("card_declined")) })
    const first = await run(w)
    expect(state(w)).toBe("placed")
    expect(w.rows[0]).toMatchObject({ attempts: 1, last_error: "card_declined" })
    expect(w.rows[0]!.next_attempt_at!.getTime()).toBe(T0.getTime() + 2 * 60 * 1000)
    expect(first.failed).toEqual([{ id: w.rows[0]!.id, step: "capture", error: "card_declined" }])
    // not before its time
    await run(w)
    expect(w.rows[0]!.attempts).toBe(1)
    for (let i = 1; i < GIFT_CARD_CAPTURE_MAX_ATTEMPTS; i++) {
      later(w, 2 * HOUR)
      await run(w)
    }
    expect(state(w)).toBe("capture_failed")
    expect(w.rows[0]!.attempts).toBe(GIFT_CARD_CAPTURE_MAX_ATTEMPTS)
    expect(w.cards).toHaveLength(0)
    expect(w.mails).toHaveLength(0)
  })

  it("nothing to capture (a canceled order's payment is gone): void, no card, no mail", async () => {
    const w = world({ capture: async () => ({ captured: false, reason: "not_card" }) })
    await run(w)
    expect(state(w)).toBe("void")
    expect(w.cards).toHaveLength(0)
    expect(w.mails).toHaveLength(0)
  })

  it("not allowed to take money here (a live key, gift cards not live): the row waits, nothing is captured", async () => {
    let asked = 0
    const w = world({ captureAllowed: false, capture: async () => (asked++, { captured: true, amount: 10_000 }) })
    const report = await run(w)
    expect(report.held).toBe(1)
    expect(asked).toBe(0)
    expect(state(w)).toBe("placed")
    expect(w.cards).toHaveLength(0)
    expect(w.mails).toHaveLength(0)
  })

  it("already captured counts as paid", async () => {
    const w = world({ capture: async () => ({ captured: false, reason: "already_captured" }) })
    await run(w)
    expect(state(w)).toBe("sent")
  })
})

describe("the code mail", () => {
  it("not sent: the card is disabled, and the next try makes a NEW card", async () => {
    let fail = true
    const w = world({ sendFails: (mail) => (mail.template === "gift-card-code" && fail ? "throw" : "ok") })
    const report = await run(w)
    expect(state(w)).toBe("paid")
    expect(w.cards).toEqual([expect.objectContaining({ status: "disabled" })])
    expect(w.rows[0]).toMatchObject({ gift_card_id: null, attempts: 1, last_error: "smtp 421 try later" })
    expect(report.failed).toEqual([{ id: w.rows[0]!.id, step: "code_mail", error: "smtp 421 try later" }])
    // not before its time
    await run(w)
    expect(w.cards).toHaveLength(1)
    fail = false
    later(w, 2 * 60 * 1000)
    await run(w)
    expect(state(w)).toBe("sent")
    expect(w.cards.map((card) => card.status)).toEqual(["disabled", "active"])
    expect(w.rows[0]!.gift_card_id).toBe(w.cards[1]!.id)
    expect(w.mails.filter((mail) => mail.template === "gift-card-code")).toHaveLength(1)
  })

  it("a throw AFTER the mail went: the card stays live, the row is sent", async () => {
    const w = world({ sendFails: (mail) => (mail.template === "gift-card-code" ? "throw_after_delivery" : "ok") })
    await run(w)
    expect(state(w)).toBe("sent")
    expect(w.cards).toEqual([expect.objectContaining({ status: "active" })])
  })

  it("the mail channel off: paid, but no card and no mail", async () => {
    const w = world({ mailOn: false })
    await run(w)
    expect(state(w)).toBe("paid")
    expect(w.cards).toHaveLength(0)
    expect(w.mails).toHaveLength(0)
  })
})

describe("an issue that lost its run (a crash between the card and the mail)", () => {
  const stuck = (delivered: boolean, age: number) => {
    const w = world()
    w.rows.push({
      id: "gcpur_9",
      order_id: "order_gc1",
      display_id: 501,
      state: "issuing",
      design_id: "karacsony",
      amount: 10_000,
      message: "",
      from_name: "",
      buyer_email: "vevo@example.test",
      recipient_email: "cimzett@example.test",
      to_self: false,
      send_at: null,
      expires_at: addMonths(T0, 12),
      gift_card_id: "gcard_old",
      issued_at: new Date(T0.getTime() - age),
      confirmed_at: T0,
      notified_at: null,
      attempts: 0,
      next_attempt_at: null,
    })
    w.cards.push({ id: "gcard_old", code: "OLD", status: "active" })
    if (delivered) w.delivered.add(giftCardCodeMailKey("gcard_old"))
    return w
  }

  it("still within its claim: left alone (another run may be mailing it)", async () => {
    const w = stuck(false, GIFT_CARD_ISSUE_CLAIM_MS - 1000)
    await run(w)
    expect(w.rows[0]!.state).toBe("issuing")
    expect(w.cards[0]!.status).toBe("active")
  })

  it("its mail went: sent, and the buyer is told", async () => {
    const w = stuck(true, GIFT_CARD_ISSUE_CLAIM_MS + 1000)
    await run(w)
    expect(w.rows[0]!.state).toBe("sent")
    expect(w.cards[0]!.status).toBe("active")
    expect(w.mails.map((mail) => mail.template)).toEqual(["gift-card-delivered"])
  })

  it("its mail's fate unknown: the card is disabled and the row goes back for a new one", async () => {
    const w = stuck(false, GIFT_CARD_ISSUE_CLAIM_MS + 1000)
    await run(w)
    expect(w.rows[0]).toMatchObject({ state: "paid", gift_card_id: null, attempts: 1 })
    expect(w.cards[0]!.status).toBe("disabled")
  })
})

describe("the buyer's confirmation", () => {
  it("already out (a crash after it went): not sent again, only marked", async () => {
    const w = world({ orders: [{ ...ORDER, purchase: { ...(ORDER.purchase as object), send_at: new Date(T0.getTime() + HOUR).toISOString() } }] })
    w.delivered.add(giftCardPurchasedMailKey("gcpur_1"))
    await run(w)
    expect(w.mails).toHaveLength(0)
    expect(w.rows[0]!.confirmed_at).toEqual(T0)
  })
})

describe("the row an order records", () => {
  it("the buyer's address lowercased, the expiry 12 months on, the send time read back", () => {
    const made = purchaseOf({ ...ORDER, purchase: { ...(ORDER.purchase as object), send_at: "2026-12-24T07:00:00.000Z" } })
    expect(made).toEqual({
      ok: true,
      record: expect.objectContaining({
        buyer_email: "vevo@example.test",
        expires_at: new Date("2027-12-12T20:00:00.000Z"),
        send_at: new Date("2026-12-24T07:00:00.000Z"),
        amount: 10_000,
        to_self: false,
      }),
    })
  })

  it("refuses what it could not mail, and names why", () => {
    const refused = (purchase: unknown, email: string | null = "a@b.test") => {
      const made = purchaseOf({ ...ORDER, email, purchase })
      return made.ok ? null : made.reason
    }
    const p = ORDER.purchase as Record<string, unknown>
    expect(refused(p, null)).toMatch(/e-mail/)
    expect(refused(null)).toMatch(/no purchase data/)
    expect(refused({ ...p, amount: 10.5 })).toMatch(/amount/)
    expect(refused({ ...p, design_id: "" })).toMatch(/design/)
    expect(refused({ ...p, recipient_email: "", to_self: false })).toMatch(/recipient/)
    expect(refused({ ...p, send_at: "holnap" })).toMatch(/send time/)
  })

  it("a malformed line is reported and never recorded", async () => {
    const w = world({ orders: [{ ...ORDER, purchase: { amount: 5 } }] })
    const report = await run(w)
    expect(w.rows).toHaveLength(0)
    expect(report.failed).toEqual([{ id: "order_gc1", step: "record", error: "the gift-card line has no design" }])
  })

  it("12 months on: a day the month lacks falls to its last day", () => {
    expect(addMonths(new Date("2027-01-31T10:00:00Z"), 1)).toEqual(new Date("2027-02-28T10:00:00Z"))
    expect(addMonths(new Date("2028-02-29T10:00:00Z"), 12)).toEqual(new Date("2029-02-28T10:00:00Z"))
    expect(addMonths(new Date("2026-12-12T20:00:00Z"), 12)).toEqual(new Date("2027-12-12T20:00:00Z"))
  })
})

describe("the language of the three mails (card 125456f5)", () => {
  it("an English order gets all three in English", async () => {
    const w = world({ locales: { order_gc1: "en" } })
    await run(w)
    expect(w.mails.map((mail) => mail.content.subject)).toEqual([
      "You bought a gift card (#501)",
      "You have received a gift card",
      "We have sent the gift card (#501)",
    ])
  })

  it("an order without a language stays Hungarian", async () => {
    const w = world()
    await run(w)
    expect(w.mails.map((mail) => mail.content.subject)).toEqual([
      "Megvetted az ajándékkártyát (#501)",
      "Ajándékkártyát kaptál",
      "Elküldtük az ajándékkártyát (#501)",
    ])
  })
})
