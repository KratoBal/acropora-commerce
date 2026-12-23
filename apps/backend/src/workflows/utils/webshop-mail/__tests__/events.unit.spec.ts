import { Modules } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../../modules/commerce-settings"
import { COMMERCE_SETTING_DEFINITIONS } from "../../../../modules/commerce-settings/definitions"
import { GET as eventsRoute } from "../../../../api/admin/webshop-mail/events/route"
import { deliverShopMail } from "../deliver"
import { MAIL_EVENTS, mailEventEnabledForTemplate, mailEventOfTemplate, mailEventState } from "../events"
import type { MailToSend } from "../prepare"
import { notifyNewsletterConfirm } from "../newsletter-confirm-mail"
import { notifyPasswordReset } from "../password-reset-mail"

/*
  WHAT TURNS THIS RED (card cdb171a9, the "Értesítések" page's switches). An event whose switch row is 0 that still sends; a row that does not WIN over the
  environment switch (the page's "on" would lie for the password reset and the newsletter confirmation); no row changing what a mail did before (the
  deploy must change nothing); a template in two events, or an event whose setting key is not a known setting; a switched-off mail leaving an outbox
  row; a settings read that fails stopping a mail that was going; the admin list reporting the wrong source, or an environment VALUE.
*/
const settingsWith = (rows: Record<string, string | undefined>) => ({
  listCommerceSettings: async (filter: { key: string }) =>
    rows[filter.key] === undefined ? [] : [{ key: filter.key, value: rows[filter.key] }],
})

const containerOf = (settings: unknown, extra: Record<string, unknown> = {}) =>
  ({
    resolve: (name: string) => {
      if (name === COMMERCE_SETTINGS_MODULE) return settings
      if (name in extra) return extra[name]
      if (name === "logger") return { warn: () => undefined, info: () => undefined, error: () => undefined }
      throw new Error(`not resolvable in this test: ${name}`)
    },
  }) as never

const PRODUCTION = { ACROPORA_SHOP_ENV: "production" } as NodeJS.ProcessEnv

describe("the customer mail events", () => {
  it("every template is in at most one event, and every event's key is a known setting with no default", () => {
    const seen = new Map<string, string>()
    for (const event of MAIL_EVENTS) {
      expect(COMMERCE_SETTING_DEFINITIONS[event.settingKey]).toBeDefined()
      expect(COMMERCE_SETTING_DEFINITIONS[event.settingKey].defaultValue).toBeUndefined()
      for (const template of event.templates) {
        expect(seen.get(template)).toBeUndefined()
        seen.set(template, event.id)
      }
    }
    expect(mailEventOfTemplate("unas-closing")).toBeNull()
    expect(mailEventOfTemplate("order-status-closed")?.id).toBe("order_status")
    expect(mailEventOfTemplate("order-status-stocking")?.id).toBe("order_stocking")
    expect(mailEventOfTemplate("order-status-closed_unsuccessfully")?.id).toBe("order_status")
  })

  /*
    THE STOCKING MAIL ON ITS OWN SWITCH (Balázs 2026-12-22 #18). WHAT TURNS THIS RED: the stocking mail still going with its own row at 0,
    or the status switch at 0 silencing it (or its 0 silencing the other status mails); with no row it goes as before.
  */
  it("the stocking mail has its own switch, apart from the other status mails", async () => {
    const createNotifications = jest.fn(async () => undefined)
    const mailOf = (template: MailToSend["template"]) =>
      ({
        to: "vevo@example.hu",
        template,
        idempotency_key: `k-${template}`,
        resource_id: "order_1",
        content: { subject: "Tárgy", text: "Szöveg", html: "<p>Szöveg</p>" },
      }) as unknown as MailToSend
    const send = (rows: Record<string, string>, template: MailToSend["template"]) =>
      deliverShopMail(containerOf(settingsWith(rows), { [Modules.NOTIFICATION]: { createNotifications } }), mailOf(template), PRODUCTION)
    expect(await send({ mail_event_order_stocking: "0" }, "order-status-stocking")).toMatchObject({ sent: false, skipped: true })
    expect(await send({ mail_event_order_stocking: "0" }, "order-status-confirmed")).toEqual({ sent: true })
    expect(await send({ mail_event_order_status: "0" }, "order-status-stocking")).toEqual({ sent: true })
    expect(await send({}, "order-status-stocking")).toEqual({ sent: true })
  })

  it("no row: the event keeps what it did before (an env switch decides, no switch means it goes)", async () => {
    const none = settingsWith({}) as never
    const placed = MAIL_EVENTS.find((e) => e.id === "order_placed")!
    const reset = MAIL_EVENTS.find((e) => e.id === "password_reset")!
    expect(await mailEventState(none, placed, {})).toEqual({ enabled: true, source: "default" })
    expect(await mailEventState(none, reset, {})).toEqual({ enabled: false, source: "env" })
    expect(await mailEventState(none, reset, { ACROPORA_PASSWORD_RESET_MAIL: "on" })).toEqual({ enabled: true, source: "env" })
  })

  it("a row wins over the environment, both ways", async () => {
    const reset = MAIL_EVENTS.find((e) => e.id === "password_reset")!
    const placed = MAIL_EVENTS.find((e) => e.id === "order_placed")!
    expect(await mailEventState(settingsWith({ mail_event_password_reset: "1" }) as never, reset, {})).toEqual({ enabled: true, source: "setting" })
    expect(
      await mailEventState(settingsWith({ mail_event_password_reset: "0" }) as never, reset, { ACROPORA_PASSWORD_RESET_MAIL: "on" })
    ).toEqual({ enabled: false, source: "setting" })
    expect(await mailEventState(settingsWith({ mail_event_order_placed: "0" }) as never, placed, {})).toEqual({ enabled: false, source: "setting" })
  })

  it("a failed settings read keeps the event's environment default (a mail that was going keeps going, one with an env switch stays off)", async () => {
    const broken = containerOf({ listCommerceSettings: async () => { throw new Error("db down") } })
    expect(await mailEventEnabledForTemplate(broken, "order-placed", {})).toBe(true)
    expect(await mailEventEnabledForTemplate(broken, "password-reset", {})).toBe(false)
    expect(await mailEventEnabledForTemplate(broken, "unas-closing", {})).toBe(true)
  })

  it("a failed settings read is said out loud, with the event and the error KIND, never silently (barracuda #1141, note 2)", async () => {
    const lines: string[] = []
    const broken = containerOf(
      { listCommerceSettings: async () => { throw new TypeError("connection to 10.0.0.1 refused") } },
      { logger: { warn: (line: string) => lines.push(line) } }
    )
    expect(await mailEventEnabledForTemplate(broken, "order-placed", {})).toBe(true)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain("order_placed")
    expect(lines[0]).toContain("TypeError")
    // the error's message (it may carry an address) is not in the line
    expect(lines[0]).not.toContain("10.0.0.1")
  })

  it("a switched-off event sends nothing and leaves no outbox row; an on one sends", async () => {
    const createNotifications = jest.fn(async () => undefined)
    const mail: MailToSend = {
      to: "vevo@example.hu",
      template: "order-placed",
      idempotency_key: "k1",
      resource_id: "order_1",
      content: { subject: "Tárgy", text: "Szöveg", html: "<p>Szöveg</p>" },
    } as MailToSend
    const off = containerOf(settingsWith({ mail_event_order_placed: "0" }), { [Modules.NOTIFICATION]: { createNotifications } })
    const result = await deliverShopMail(off, mail, PRODUCTION)
    expect(result).toMatchObject({ sent: false, skipped: true })
    expect(createNotifications).not.toHaveBeenCalled()
    const on = containerOf(settingsWith({ mail_event_order_placed: "1" }), { [Modules.NOTIFICATION]: { createNotifications } })
    expect(await deliverShopMail(on, mail, PRODUCTION)).toEqual({ sent: true })
    expect(createNotifications).toHaveBeenCalledTimes(1)
  })

  /*
    THE THREE NEW SWITCHES (barracuda's E7 proposal, 2026-12-18). WHAT TURNS THIS RED: a payment link, reminder, stock alert or
    "Google linked" mail with no event (it cannot be switched off), or one that still goes with its row at 0 (or leaves an outbox
    row); the Google link CONFIRMATION, the old shop's closing mail or a gift card mail getting a switch (they must not).
  */
  it("the payment link and reminder, the stock alert mails and the Google-linked notice have their event; the confirmation and the closing do not", async () => {
    expect(mailEventOfTemplate("order-payment-link")?.id).toBe("payment_link")
    expect(mailEventOfTemplate("order-payment-reminder")?.id).toBe("payment_link")
    expect(mailEventOfTemplate("stock-alert-confirm")?.id).toBe("stock_alert")
    expect(mailEventOfTemplate("stock-alert-arrival")?.id).toBe("stock_alert")
    expect(mailEventOfTemplate("google-linked")?.id).toBe("google_linked")
    expect(mailEventOfTemplate("google-link-confirm")).toBeNull()
    expect(mailEventOfTemplate("unas-closing")).toBeNull()
    const createNotifications = jest.fn(async () => undefined)
    for (const [template, key] of [
      ["order-payment-link", "mail_event_payment_link"],
      ["order-payment-reminder", "mail_event_payment_link"],
      ["stock-alert-confirm", "mail_event_stock_alert"],
      ["stock-alert-arrival", "mail_event_stock_alert"],
      ["google-linked", "mail_event_google_linked"],
    ] as const) {
      const mail = {
        to: "vevo@example.hu",
        template,
        idempotency_key: `k-${template}`,
        resource_id: "x_1",
        content: { subject: "Tárgy", text: "Szöveg", html: "<p>Szöveg</p>" },
      } as unknown as MailToSend
      const off = containerOf(settingsWith({ [key]: "0" }), { [Modules.NOTIFICATION]: { createNotifications } })
      expect(await deliverShopMail(off, mail, PRODUCTION)).toMatchObject({ sent: false, skipped: true })
      // no row: it goes as before (the deploy changes nothing)
      const none = containerOf(settingsWith({}), { [Modules.NOTIFICATION]: { createNotifications } })
      expect(await deliverShopMail(none, mail, PRODUCTION)).toEqual({ sent: true })
    }
    // the five "off" sends made no notification; the five "no row" sends made one each
    expect(createNotifications).toHaveBeenCalledTimes(5)
  })

  it("the password reset and the newsletter confirmation follow the row over their environment switch", async () => {
    const ENV = {
      ACROPORA_WEBSHOP_MAIL: "on",
      GMAIL_WEBSHOP_CLIENT_ID: "a",
      GMAIL_WEBSHOP_CLIENT_SECRET: "b",
      GMAIL_WEBSHOP_REFRESH_TOKEN: "c",
      ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
      ACROPORA_STOREFRONT_URL: "https://kirakat.example.test/",
    } as NodeJS.ProcessEnv
    const reset = { customer_id: "cus_1", to: "vevo@example.hu", name: null, language: "hu", token: "t" }
    // the environment switch is OFF, a row 1 turns it on: it gets past the switch (and is then stopped by nothing here: it is handed to the outbox)
    const turnedOn = containerOf(settingsWith({ mail_event_password_reset: "1" }), {
      "webshop_mail_outbox": { listWebshopMailOutboxes: async () => [], createWebshopMailOutboxes: async () => ({}) },
    })
    expect((await notifyPasswordReset(turnedOn, reset, ENV)) as { reason?: string }).not.toMatchObject({ reason: "switch_off" })
    // the environment switch is ON, a row 0 turns it off
    const turnedOff = containerOf(settingsWith({ mail_event_password_reset: "0" }))
    expect(await notifyPasswordReset(turnedOff, reset, { ...ENV, ACROPORA_PASSWORD_RESET_MAIL: "on" })).toEqual({ sent: false, reason: "switch_off" })
    const newsletterOff = containerOf(settingsWith({ mail_event_newsletter_subscribe: "0" }))
    expect(
      await notifyNewsletterConfirm(newsletterOff, { id: "s1", to: "vevo@example.hu", token: "t", language: "hu" } as never, { ...ENV, ACROPORA_NEWSLETTER_CONFIRM_MAIL: "on" })
    ).toEqual({ sent: false, reason: "switch_off" })
  })

  it("the admin list names each event's state and source, and the variable NAME, never a value", async () => {
    const send = jest.fn()
    const req = { scope: containerOf(settingsWith({ mail_event_order_status: "0" })) } as never
    process.env.ACROPORA_PASSWORD_RESET_MAIL = "on"
    try {
      await eventsRoute(req, { json: send } as never)
    } finally {
      delete process.env.ACROPORA_PASSWORD_RESET_MAIL
    }
    const events = send.mock.calls[0][0].events as { id: string; enabled: boolean; source: string; env_switch: string | null; key: string }[]
    expect(events.map((e) => e.id)).toEqual(MAIL_EVENTS.map((e) => e.id))
    expect(events.find((e) => e.id === "order_status")).toMatchObject({ enabled: false, source: "setting", key: "mail_event_order_status" })
    expect(events.find((e) => e.id === "order_placed")).toMatchObject({ enabled: true, source: "default", env_switch: null })
    expect(events.find((e) => e.id === "password_reset")).toMatchObject({ enabled: true, source: "env", env_switch: "ACROPORA_PASSWORD_RESET_MAIL" })
    expect(JSON.stringify(events)).not.toContain('"on"')
  })
})
