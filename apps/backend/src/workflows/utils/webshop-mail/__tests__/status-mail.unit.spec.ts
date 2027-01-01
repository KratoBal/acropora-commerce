import { readFileSync } from "node:fs"
import { join } from "node:path"

import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../../../modules/gift-card"
import type { OrderMoneyPart } from "../../order-refunds"
import { orderMailOperations, statusMailOperations } from "../operations"
import type { LoadedOrder } from "../prepare"
import {
  isStatusMailStatus,
  PICKUP_DROPPED_LINE,
  prepareStatusMail,
  refundLines,
  renderStatusMail,
  statusMailKey,
  type StatusMailStatus,
} from "../status-mail"
import { notifyStatusChange } from "../status-notify"
import {
  AdminResendOrderStatusNotification,
  AdminTransitionOrderBusinessStatus,
} from "../../../../api/admin/order-business-status/validators"
import middlewares from "../../../../api/middlewares"
import { PICKUP_PLACE_LINE } from "../pickup-place"

/**
 * THE STATUS MAILS (Rendelések prompt, point 10). MI PIROSÍT: ha a Feldolgozásra vár a
 * visszaigazolás MELLETT második levelet kapna; ha a Kiszállítás a „Feladtuk”
 * levél mellé is menne; ha ugyanarra a változásra kétszer menne, de az
 * újraküldés NEM menne; ha nem forintban állna az összeg; ha kézbesítési
 * napot vagy nyitvatartást ígérne; ha a kikapcsolt csatornán menne; ha a
 * hibás küldés visszafordítaná vagy eldobná a választ.
 */
const NBSP = " "
const ON = {
  ACROPORA_SHOP_ENV: "production",
  ACROPORA_WEBSHOP_MAIL: "on",
  GMAIL_WEBSHOP_CLIENT_ID: "a",
  GMAIL_WEBSHOP_CLIENT_SECRET: "b",
  GMAIL_WEBSHOP_REFRESH_TOKEN: "c",
}

const rendeles = (over: Partial<LoadedOrder> = {}): LoadedOrder => ({
  id: "order_42",
  display_id: 42,
  email: "vevo@example.test",
  total: 14000,
  items: [{ title: "Hanna HI780-25", quantity: 1, total: 10500 }],
  shipping: [{ name: "GLS házhozszállítás", amount: 3500 }],
  payment: "ONLINE_CARD",
  ...over,
})

const deps = (
  order: LoadedOrder | null,
  { sent = false, shipped = false, refunds = null as OrderMoneyPart[] | null, dropped = false } = {}
) => ({
  loadOrder: jest.fn(async () => order),
  alreadySent: jest.fn(async () => sent),
  shippedMailSent: jest.fn(async () => shipped),
  refundsOf: jest.fn(async () => refunds),
  pickupDroppedOf: jest.fn(async () => dropped),
})

type Sent = { template: string; trigger?: string; idempotency_key: string; content: { subject: string; text: string; html: string } }
const mailOf = (result: unknown) => (result as { mail: Sent }).mail

describe("which statuses mail", () => {
  it("every status but Feldolgozásra vár has a mail of its own; Feldolgozásra vár is the order confirmation", () => {
    expect(
      ["confirmed", "stocking", "out_for_delivery", "ready_for_pickup", "closed", "closed_unsuccessfully"].every(isStatusMailStatus)
    ).toBe(true)
    expect(["pending_processing"].some(isStatusMailStatus)).toBe(false)
  })

  it("a status without a mail of its own sends nothing", async () => {
    for (const status of ["pending_processing"] as const) {
      const d = deps(rendeles())
      expect(await prepareStatusMail({ orderId: "order_42", status, historyId: "h1" }, d, ON)).toEqual({
        status: "skip",
        reason: "no_mail_for_status",
      })
      expect(d.loadOrder).not.toHaveBeenCalled()
    }
  })
})

/*
  THE TWO STATUSES THAT HAD NO MAIL (card cdb171a9). MI PIROSÍT: ha a Készletezés alatt levele nem Balázs szövege (szó szerint, a "közelebb közelebb" elütéssel együtt: az ő listáján van, nem én javítom); ha a Sikertelenül
  lezárt levele egy "egy lépéssel közelebb" üzenetet vinne egy lezárt rendelésre; ha a Sikertelenül lezárt levele feloldott zárolást írna egy megterhelt kártyára, vagy pénzről szólna ott, ahol nem érkezett (3d48e648); ha a két levél a státuszváltás kulcsa nélkül menne.
*/
describe("the Készletezés alatt and Sikertelenül lezárt mails", () => {
  it("Készletezés alatt carries Balázs's text word for word, keyed by the history row", async () => {
    const result = await prepareStatusMail({ orderId: "order_42", status: "stocking", historyId: "h11" }, deps(rendeles()), ON)
    const mail = mailOf(result)
    expect(mail.template).toBe("order-status-stocking")
    expect(mail.idempotency_key).toBe("order-status:order_42:h11")
    expect(mail.trigger).toBe("order-status:h11")
    expect(mail.content.subject).toBe("Egy lépéssel közelebb a rendelésed (#42)")
    expect(mail.content.text).toContain("Igen, jól olvastad!")
    expect(mail.content.text).toContain(
      "A rendelésed egy lépéssel közelebb közelebb került hozzád! Gőzerővel dolgozunk, hogy mihamarabb megkapd a szuper termékeket, amiket választottál."
    )
  })

  it("Sikertelenül lezárt says the order was closed and what goes back, and never claims progress", async () => {
    const refunds: OrderMoneyPart[] = [
      { kind: "gift_card", amount: 3000, done: false },
      { kind: "card", amount: 11000, done: true },
    ]
    const result = await prepareStatusMail(
      { orderId: "order_42", status: "closed_unsuccessfully", historyId: "h12" },
      deps(rendeles(), { refunds }),
      ON
    )
    const mail = mailOf(result)
    expect(mail.template).toBe("order-status-closed_unsuccessfully")
    expect(mail.content.subject).toBe("A rendelésedet nem tudtuk teljesíteni (#42)")
    expect(mail.content.text).toContain("ezért lezártuk")
    expect(mail.content.text).toContain(`Visszaírjuk az ajándékkártyádra: 3${NBSP}000`)
    expect(mail.content.text).toContain(`Visszatérítettük a bankkártyádra: 11${NBSP}000`)
    expect(mail.content.text).not.toContain("zárol")
    // the OS renders the same parts
    expect((result as { mail: { render: unknown } }).mail.render).toMatchObject({ facts: { refunds } })
    expect(mail.content.text).not.toContain("közelebb")
  })

  it("the hold is told of a held card only; no money, no word of money; unread, nothing is claimed about how it goes back", () => {
    const text = (refunds: OrderMoneyPart[] | null) => renderStatusMail("closed_unsuccessfully", rendeles({ payment: "COD" }), refunds).text
    expect(refundLines([{ kind: "card_hold", amount: 14000, done: true }])).toEqual([expect.stringMatching(/^Feloldottuk a zárolást a bankkártyádon: 14/)])
    expect(refundLines([])).toEqual([])
    expect(text([])).not.toMatch(/kártyá|vissza|zárol|fizettél/i)
    expect(text(null)).toContain("Ha a rendelésre már fizettél, a pénzedet visszakapod.")
    expect(text(null)).not.toContain("zárol")
    // a refund that went out is followed by the bank's own delay; one still to be sent is not
    expect(refundLines([{ kind: "card", amount: 1, done: true }])).toHaveLength(2)
    expect(refundLines([{ kind: "card", amount: 1, done: false }])).toHaveLength(1)
  })

  it("the words are the order page's own", () => {
    const page = readFileSync(join(__dirname, "../../../../../../storefront/src/lib/i18n/dictionary/hu.ts"), "utf8")
    const words = page.slice(page.indexOf("    refunds: {"), page.indexOf("bankNote:", page.indexOf("    refunds: {")) + 100)
    for (const kind of ["gift_card", "card", "card_hold", "transfer", "other"] as const)
      for (const done of [true, false]) {
        const label = refundLines([{ kind, amount: 1, done }])[0]!.split(":")[0]
        expect(words).toContain(`${done ? "done" : "pending"}: "${label}"`)
      }
    expect(words).toContain(refundLines([{ kind: "card", amount: 1, done: true }])[1])
  })

  // card c550937d
  it("says that the pickup part of a mixed cart is not coming, and tells the OS's renderer", async () => {
    const mail = async (dropped: boolean) => {
      const result = await prepareStatusMail(
        { orderId: "order_42", status: "closed_unsuccessfully", historyId: "h15" },
        deps(rendeles(), { refunds: [], dropped }),
        ON
      )
      if (result.status !== "send") throw new Error(result.status)
      return result.mail
    }
    const said = await mail(true)
    expect(said.content.text).toContain(PICKUP_DROPPED_LINE)
    expect(said.render).toMatchObject({ facts: { pickup_dropped: true } })
    const plain = await mail(false)
    expect(plain.content.text).not.toContain("bolti átvételes rész")
    expect((plain.render as { facts: object }).facts).not.toHaveProperty("pickup_dropped")
  })

  it("no other status asks for the money", async () => {
    const d = deps(rendeles())
    await prepareStatusMail({ orderId: "order_42", status: "closed", historyId: "h14" }, d, ON)
    expect(d.refundsOf).not.toHaveBeenCalled()
  })

  it("the parts are read from the order's payments, card-only too; an order that cannot be read is null, not empty", async () => {
    const warn = jest.fn()
    const read = (graph: () => Promise<unknown>) =>
      statusMailOperations({
        resolve: (key: string) => (key === ContainerRegistrationKeys.QUERY ? { graph } : { warn }),
      } as never).refundsOf("order_42")
    const stripe = { provider_id: "pp_stripe_stripe", amount: 14000, captures: [{ amount: 14000 }], refunds: [{ amount: 14000 }], canceled_at: null }
    const of = (payments: unknown[]) => async () => ({ data: [{ id: "order_42", status: "canceled", credit_lines: [], payment_collections: [{ payments }] }] })
    expect(await read(of([stripe]))).toEqual([{ kind: "card", amount: 14000, done: true }])
    expect(await read(of([]))).toEqual([])
    expect(await read(async () => ({ data: [] }))).toBeNull()
    expect(await read(async () => Promise.reject(new TypeError("titok")))).toBeNull()
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0]![0]).not.toContain("titok")
  })

  // red: a pickup half's mail saying that the hold is released while it stands for the shipped order (barracuda, 81899)
  it("a mixed cart's pickup half: the shared hold is not its own to speak of, its own charge is", async () => {
    const read = (payment: object, metadata: object | null) =>
      statusMailOperations({
        resolve: () => ({
          graph: async () => ({
            data: [{ id: "order_42", status: "canceled", metadata, credit_lines: [], payment_collections: [{ payments: [payment] }] }],
          }),
        }),
      } as never).refundsOf("order_42")
    const half = { acropora_parent_order_id: "order_41" }
    const hold = { provider_id: "pp_stripe_stripe", amount: 12000, captures: [], refunds: [], canceled_at: "2026-12-25T10:00:00.000Z" }
    const charged = { ...hold, captures: [{ amount: 12000 }], refunds: [{ amount: 12000 }], canceled_at: null }
    expect(await read(hold, half)).toBeNull()
    expect(await read({ ...hold, canceled_at: null }, half)).toBeNull()
    expect(await read(hold, null)).toEqual([{ kind: "card_hold", amount: 12000, done: true }])
    expect(await read(charged, half)).toEqual([{ kind: "card", amount: 12000, done: true }])
  })

  // red: "Végösszeg: 0 Ft" under rows of 11 500 Ft; or the payment link's page losing the amount that is really to pay
  it("a cancelled order's total is its rows', less the card and the points; the payment page's loader keeps Medusa's", async () => {
    const row = {
      id: "order_42",
      display_id: 42,
      status: "canceled",
      email: "vevo@example.test",
      total: 0,
      items: [{ id: "i1", title: "Haleledel", quantity: 1, total: 8000 }],
      shipping_methods: [{ id: "s1", name: "GLS", total: 3500 }],
      credit_lines: [
        { id: "c1", reference: "gift_card", amount: 3000 },
        { id: "c2", reference: "loyalty_points", amount: 500 },
        // the line Medusa zeroes a cancelled order with
        { id: "c3", reference: "order", amount: 8000 },
      ],
      payment_collections: [],
    }
    const container = (over: object = {}) =>
      ({ resolve: () => ({ graph: async () => ({ data: [{ ...row, ...over }] }) }) }) as never
    expect((await statusMailOperations(container()).loadOrder("order_42"))?.total).toBe(8000)
    expect((await statusMailOperations(container({ status: "pending", total: 11400 })).loadOrder("order_42"))?.total).toBe(11400)
    expect((await orderMailOperations(container()).loadOrder("order_42"))?.total).toBe(0)
  })

  it("a gift card whose ledger cannot be read: null, never the other part alone and never an empty list", async () => {
    const credit = { id: "cl_1", reference: "gift_card", reference_id: "gc_1", amount: 3000, metadata: { cart_id: "cart_1" } }
    const stripe = { provider_id: "pp_stripe_stripe", amount: 14000, captures: [{ amount: 14000 }], refunds: [], canceled_at: null }
    const data = [{ id: "order_42", status: "canceled", credit_lines: [credit], payment_collections: [{ payments: [stripe] }] }]
    const read = (listGiftCardTransactions: () => Promise<unknown>) =>
      statusMailOperations({
        resolve: (key: string) =>
          key === ContainerRegistrationKeys.QUERY
            ? { graph: async () => ({ data }) }
            : key === GIFT_CARD_MODULE
              ? { listGiftCardTransactions }
              : { warn: jest.fn() },
      } as never).refundsOf("order_42")
    expect(await read(async () => Promise.reject(new Error("down")))).toBeNull()
    expect((await read(async () => []))?.map((part) => part.kind).sort()).toEqual(["card", "gift_card"])
  })

  it("both go through the same guards: no address, a mail switched off, a repeat", async () => {
    for (const status of ["stocking", "closed_unsuccessfully"] as const) {
      expect(
        await prepareStatusMail({ orderId: "order_42", status, historyId: "h13" }, deps(rendeles({ email: " " })), ON)
      ).toEqual({ status: "skip", reason: "no_email" })
      expect(await prepareStatusMail({ orderId: "order_42", status, historyId: "h13" }, deps(rendeles()), {})).toEqual({
        status: "skip",
        reason: "mail_off",
      })
      expect(
        await prepareStatusMail({ orderId: "order_42", status, historyId: "h13" }, deps(rendeles(), { sent: true }), ON)
      ).toEqual({ status: "skip", reason: "already_sent" })
    }
  })
})

describe("when a status mail goes", () => {
  it("one mail per change, keyed and triggered by the history row", async () => {
    const result = await prepareStatusMail({ orderId: "order_42", status: "confirmed", historyId: "h7" }, deps(rendeles()), ON)
    const mail = mailOf(result)
    expect(mail.template).toBe("order-status-confirmed")
    expect(mail.idempotency_key).toBe("order-status:order_42:h7")
    expect(mail.trigger).toBe("order-status:h7")
    expect(mail.content.subject).toBe("Visszaigazoltuk a rendelésedet (#42)")
  })

  it("not twice for the same change; a resend is a new key and goes even after a success", async () => {
    expect(
      await prepareStatusMail({ orderId: "order_42", status: "closed", historyId: "h9" }, deps(rendeles(), { sent: true }), ON)
    ).toEqual({ status: "skip", reason: "already_sent" })

    const resend = await prepareStatusMail(
      { orderId: "order_42", status: "closed", historyId: "h9", resendAt: 1759680000000 },
      deps(rendeles(), { sent: true }),
      ON
    )
    expect(mailOf(resend).idempotency_key).toBe(statusMailKey("order_42", "h9", 1759680000000))
    expect(mailOf(resend).idempotency_key).not.toBe(statusMailKey("order_42", "h9"))
    expect(mailOf(resend).trigger).toBe("order-status:h9")
  })

  it("Kiszállítás stands back when the Feladtuk mail already went, and only Kiszállítás does", async () => {
    expect(
      await prepareStatusMail(
        { orderId: "order_42", status: "out_for_delivery", historyId: "h3" },
        deps(rendeles(), { shipped: true }),
        ON
      )
    ).toEqual({ status: "skip", reason: "shipped_mail_sent" })
    const closed = await prepareStatusMail({ orderId: "order_42", status: "closed", historyId: "h4" }, deps(rendeles(), { shipped: true }), ON)
    expect(closed.status).toBe("send")
  })

  it("off, no address, no order: nothing", async () => {
    const input = { orderId: "order_42", status: "confirmed" as const, historyId: "h1" }
    expect(await prepareStatusMail(input, deps(rendeles()), {})).toEqual({ status: "skip", reason: "mail_off" })
    expect(await prepareStatusMail(input, deps(rendeles({ email: "  " })), ON)).toEqual({ status: "skip", reason: "no_email" })
    expect(await prepareStatusMail(input, deps(null), ON)).toEqual({ status: "skip", reason: "order_missing" })
  })
})

describe("what a status mail says", () => {
  const all: StatusMailStatus[] = ["confirmed", "out_for_delivery", "ready_for_pickup", "closed"]

  it("the amounts in forint, grouped; the order number; the shop's address", () => {
    for (const status of all) {
      const { text, html } = renderStatusMail(status, rendeles())
      expect(text).toContain("Rendelés: #42")
      expect(text).toContain(`Végösszeg: 14${NBSP}000 Ft`)
      expect(text).toContain(`Szállítás: GLS házhozszállítás, 3${NBSP}500 Ft`)
      expect(text).toContain("webshop@acropora.hu")
      expect(text).not.toMatch(/HUF/)
      expect(html).toContain("Hanna HI780-25 × 1")
    }
  })

  it("promises no day, no hours, no further mail", () => {
    for (const status of all) {
      // the shop's own opening hours stand in the pickup mail (370f702d): they are where to go, not a promise about the order
      const text = renderStatusMail(status, rendeles()).text.replace(PICKUP_PLACE_LINE, "")
      expect(text).not.toMatch(/holnap|munkanap|napon belül|nyitva|nyitvatartás|értesítünk|órá(n|ig)/i)
    }
  })

  it("the amount due only where it is still due: cash on delivery on the way, pay at the shop on collection", () => {
    const due = (status: StatusMailStatus, payment: LoadedOrder["payment"]) =>
      renderStatusMail(status, rendeles({ payment })).text.includes(`ÁTVÉTELKOR FIZETENDŐ: 14${NBSP}000 Ft`)
    expect(due("out_for_delivery", "COD")).toBe(true)
    expect(due("ready_for_pickup", "PAY_AT_STORE")).toBe(true)
    expect(due("out_for_delivery", "ONLINE_CARD")).toBe(false)
    expect(due("ready_for_pickup", "ONLINE_CARD")).toBe(false)
    expect(due("closed", "COD")).toBe(false)
    expect(due("confirmed", "PAY_AT_STORE")).toBe(false)
  })

  it("the pickup mail says where to collect and when the shop is open, the others do not", () => {
    for (const status of all) {
      const { text } = renderStatusMail(status, rendeles())
      expect(text.includes(PICKUP_PLACE_LINE)).toBe(status === "ready_for_pickup")
    }
    expect(PICKUP_PLACE_LINE).toContain("Nyitvatartás: Kedd-Péntek 10-18, Szombat 10-14, Vasárnap-Hétfő Zárva.")
  })

  it("the subjects", () => {
    expect(all.map((status) => renderStatusMail(status, rendeles()).subject)).toEqual([
      "Visszaigazoltuk a rendelésedet (#42)",
      "Úton van a rendelésed (#42)",
      "Átvehető a rendelésed (#42)",
      "Köszönjük a vásárlást (#42)",
    ])
  })

  it("escapes catalogue text in the HTML", () => {
    const { html } = renderStatusMail("confirmed", rendeles({ items: [{ title: "<b>x</b>", quantity: 1, total: 1 }] }))
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;")
    expect(html).not.toContain("<b>x</b>")
  })
})

describe("notifyStatusChange", () => {
  const container = (notification: { createNotifications: jest.Mock; listNotifications: jest.Mock }, order: unknown) => {
    const errors: string[] = []
    return {
      errors,
      scope: {
        resolve: (key: string) => {
          if (key === "logger") return { error: (m: string) => errors.push(m), info: () => {} }
          if (key === "notification") return notification
          if (key === "query") return { graph: async () => ({ data: order ? [order] : [] }) }
          throw new Error(`unexpected resolve ${key}`)
        },
      } as never,
    }
  }
  const medusaOrder = {
    id: "order_42",
    display_id: 42,
    email: "vevo@example.test",
    total: 14000,
    items: [{ title: "Hanna HI780-25", quantity: 1, total: 10500 }],
    shipping_methods: [{ name: "GLS házhozszállítás", total: 3500 }],
    payment_collections: [],
  }

  const env = process.env
  beforeEach(() => {
    process.env = { ...env, ...ON }
  })
  afterEach(() => {
    process.env = env
  })

  it("a failed send answers failed and does not throw: the status change stands", async () => {
    const notification = {
      createNotifications: jest.fn(async () => {
        throw new Error("provider down")
      }),
      listNotifications: jest.fn(async () => []),
    }
    const { scope, errors } = container(notification, medusaOrder)
    await expect(
      notifyStatusChange(scope, { orderId: "order_42", status: "confirmed", historyId: "h1" })
    ).resolves.toEqual({ sent: false, reason: "failed" })
    expect(errors.join()).toContain("provider down")
  })

  it("with the OS rendering and the OS down, the mail waits in the outbox: queued, not failed", async () => {
    process.env = {
      ...process.env,
      ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
      ACROPORA_OS_MAIL_RENDER_URL: "https://os.example.test/integrations/webshop-mail/render",
      ACROPORA_OS_MAIL_TOKEN: "proba-token-nem-valodi",
    }
    const fetch = jest
      .spyOn(global, "fetch")
      .mockImplementation(async () => ({ status: 503, json: async () => ({ message: "Karbantartás" }) }) as Response)
    const notification = { createNotifications: jest.fn(async () => [{}]), listNotifications: jest.fn(async () => []) }
    const rows: Array<Record<string, unknown>> = []
    const outbox = {
      // by id the row as stored (the try reads it again before it renders); by key none yet, so the mail is created
      listWebshopMailOutboxes: async (filters: { id?: string }) => (filters?.id ? rows.filter((r) => r.id === filters.id) : []),
      claimUnsentWebshopMail: async (id: string) => rows.some((r) => r.id === id),
      createWebshopMailOutboxes: async (row: Record<string, unknown>) => (rows.push({ id: "wmout_1", ...row }), rows[0]),
      updateWebshopMailOutboxes: async (changes: Record<string, unknown>) => Object.assign(rows[0], changes),
    }
    const { scope } = container(notification, medusaOrder)
    const resolve = (scope as { resolve: (key: string) => unknown }).resolve
    const withOutbox = { resolve: (key: string) => (key === "webshop_mail_outbox" ? outbox : resolve(key)) } as never
    try {
      expect(await notifyStatusChange(withOutbox, { orderId: "order_42", status: "confirmed", historyId: "h1" })).toEqual({
        sent: false,
        reason: "queued",
      })
    } finally {
      fetch.mockRestore()
    }
    expect(notification.createNotifications).not.toHaveBeenCalled()
    expect(rows[0]).toMatchObject({ template: "order-status-confirmed", failure_kind: "transient" })
  })

  it("sends with the row's trigger, on the order", async () => {
    const notification = { createNotifications: jest.fn(async () => [{}]), listNotifications: jest.fn(async () => []) }
    const { scope } = container(notification, medusaOrder)
    expect(await notifyStatusChange(scope, { orderId: "order_42", status: "ready_for_pickup", historyId: "h5" })).toEqual({ sent: true })
    expect(notification.createNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        template: "order-status-ready_for_pickup",
        trigger_type: "order-status:h5",
        resource_id: "order_42",
        resource_type: "order",
        idempotency_key: "order-status:order_42:h5",
      })
    )
  })
})

describe("the admin bodies", () => {
  it("notify_customer is an optional boolean on the transition body", () => {
    expect(AdminTransitionOrderBusinessStatus.parse({ status: "confirmed" })).toEqual({ status: "confirmed" })
    expect(AdminTransitionOrderBusinessStatus.parse({ status: "closed", notify_customer: false })).toEqual({
      status: "closed",
      notify_customer: false,
    })
    expect(AdminTransitionOrderBusinessStatus.safeParse({ status: "closed", notify_customer: "false" }).success).toBe(false)
  })

  it("the resend body: an optional history row, nothing else", () => {
    expect(AdminResendOrderStatusNotification.safeParse({}).success).toBe(true)
    expect(AdminResendOrderStatusNotification.safeParse({ history_id: "h1" }).success).toBe(true)
    expect(AdminResendOrderStatusNotification.safeParse({ history_id: "" }).success).toBe(false)
    expect(AdminResendOrderStatusNotification.safeParse({ status: "closed" }).success).toBe(false)
  })

  it("the resend route validates its body", () => {
    const route = (middlewares.routes ?? []).find(
      (r) => r.matcher === "/admin/order-business-status/:order_id/resend-notification"
    )
    expect(route?.methods).toEqual(["POST"])
    expect(route?.middlewares?.length).toBe(1)
  })
})

// Red when a status mail of a card-paid order lists no card row, or names no way of paying when the card paid all.
describe("a status mail of a gift card order", () => {
  it("the rows of the order confirmation, and the card as the way of paying when it paid all", () => {
    const text = renderStatusMail(
      "confirmed",
      rendeles({
        total: 0,
        gift_card: 11500,
        payment: null,
        items: [{ title: "Haleledel", quantity: 1, total: 8000 }],
        shipping: [{ name: "GLS", amount: 3500 }],
      })
    ).text.replace(/\s/g, " ")
    expect(text).toContain("- Ajándékkártya: -11 500 Ft - Végösszeg: 0 Ft - Fizetés: Ajándékkártya")
  })
})

// a gift card is not made up (card 125456f5): the confirmed mail of a gift-card order names e-mail, a goods order keeps the words
describe("the confirmed status mail of a gift-card order", () => {
  const text = (over: Partial<LoadedOrder>) => renderStatusMail("confirmed", rendeles(over)).text

  it("says the card goes by e-mail, not that it is being made up", () => {
    expect(text({ digital: true })).toContain("visszaigazoltuk. Az ajándékkártyát e-mailben küldjük el.")
    expect(text({ digital: true })).not.toContain("összekészítjük")
    expect(text({})).toContain("visszaigazoltuk. Most összekészítjük.")
  })
})
