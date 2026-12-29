const deliverShopMail = jest.fn()
jest.mock("../../webshop-mail/deliver", () => ({
  deliverShopMail: (...args: unknown[]) => deliverShopMail(...args),
}))

import { LINK_TOKEN_MINUTES } from "../link-token"
import { notifyGoogleLinkConfirmation, notifyGoogleLinked } from "../notify"

/*
  WHAT TURNS THIS RED (card 28d69de0, slice 3). A Google mail built by the shop (the OS renders it); sent with the mail switch or the OS
  renderer off, or without the storefront's https address; the confirmation link not on the confirmation page, not carrying the token, or in
  another language than asked; its lifetime not the token's; a queued confirmation told as "cannot go" (the storefront would send the visitor
  away though the mail will come); the notice not saying whether a password was removed, or not pointing to the "Elfelejtett jelszó" page;
  two notices for one tie, or one for two; an address or a token in the log; either throwing.
*/
const ON = {
  ACROPORA_WEBSHOP_MAIL: "on",
  GMAIL_WEBSHOP_CLIENT_ID: "id",
  GMAIL_WEBSHOP_CLIENT_SECRET: "secret",
  GMAIL_WEBSHOP_REFRESH_TOKEN: "refresh",
  ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
  ACROPORA_STOREFRONT_URL: "https://kirakat.example.test/valami?x=1",
} as NodeJS.ProcessEnv
const EN = { ...ON, ACROPORA_WEBSHOP_MAIL_ENGLISH: "on" } as NodeJS.ProcessEnv

const warnings: string[] = []
const container = {
  resolve: () => ({ warn: (message: string) => warnings.push(message) }),
} as never

const TOKEN = "eyJib2R5.alairas+/="
const confirmation = { customer_id: "cus_1", email: "vevo@ceg.example.invalid", name: "Kiss Anna", token: TOKEN, locale: "hu" as const }
const linked = {
  authIdentityId: "authid_google",
  customer_id: "cus_1",
  email: "vevo@ceg.example.invalid",
  name: "Kiss Anna",
  password_removed: true,
  locale: "hu" as const,
}

beforeEach(() => {
  deliverShopMail.mockReset()
  deliverShopMail.mockResolvedValue({ sent: true })
  warnings.length = 0
})

describe("the Google confirmation mail", () => {
  it("GL-CONFIRM: hands the OS the confirmation page's link (token encoded) and the token's lifetime, with the account's common facts", async () => {
    expect(await notifyGoogleLinkConfirmation(container, confirmation, ON)).toBe(true)
    const mail = deliverShopMail.mock.calls[0][1]
    expect(mail).toMatchObject({
      to: "vevo@ceg.example.invalid",
      template: "google-link-confirm",
      resource_id: "cus_1",
      content: { subject: "", text: "", html: "" },
    })
    expect(mail.render).toEqual({
      template: "google-link-confirm",
      facts: {
        confirm_url: `https://kirakat.example.test/hu/auth/google/megerosites?token=${encodeURIComponent(TOKEN)}`,
        valid_minutes: LINK_TOKEN_MINUTES,
      },
    })
    expect(LINK_TOKEN_MINUTES).toBe(30)
    expect(mail.common).toEqual({ customer_name: "Kiss Anna", order_created_at: null, locale: "hu", order_view_url: null })
    expect(mail.idempotency_key).toMatch(/^google-link-confirm:cus_1:[0-9a-f]{16}$/)
    expect(mail.idempotency_key).not.toContain(TOKEN)
  })

  it("GL-CONFIRM-NAME: the name is asked for in the order of the mail's actual language, not the request's", async () => {
    const name = (locale: "hu" | "en") => (locale === "en" ? "Anna Kiss" : "Kiss Anna")
    await notifyGoogleLinkConfirmation(container, { ...confirmation, name, locale: "en" }, EN)
    await notifyGoogleLinkConfirmation(container, { ...confirmation, name, locale: "en" }, ON)
    expect(deliverShopMail.mock.calls.map((call) => call[1].common.customer_name)).toEqual(["Anna Kiss", "Kiss Anna"])
  })

  it("GL-CONFIRM-EN: English when asked AND the English mails are on; Hungarian otherwise", async () => {
    await notifyGoogleLinkConfirmation(container, { ...confirmation, locale: "en" }, EN)
    expect(deliverShopMail.mock.calls[0][1].common.locale).toBe("en")
    expect(deliverShopMail.mock.calls[0][1].render.facts.confirm_url).toContain("/en-hu/auth/google/megerosites?token=")
    await notifyGoogleLinkConfirmation(container, { ...confirmation, locale: "en" }, ON)
    expect(deliverShopMail.mock.calls[1][1].common.locale).toBe("hu")
  })

  it("GL-CONFIRM-QUEUED: a mail waiting in the outbox for the OS counts as handed over (the storefront says 'if it arrives')", async () => {
    deliverShopMail.mockResolvedValue({ sent: false, queued: true, reason: "the OS is down" })
    expect(await notifyGoogleLinkConfirmation(container, confirmation, ON)).toBe(true)
  })

  it("GL-CONFIRM-OFF: no mail switch, no OS renderer or no https storefront address: false, nothing delivered", async () => {
    for (const over of [
      { ACROPORA_WEBSHOP_MAIL: undefined },
      { ACROPORA_WEBSHOP_MAIL_RENDERER: "local" },
      { ACROPORA_STOREFRONT_URL: undefined },
      { ACROPORA_STOREFRONT_URL: "http://kirakat.example.test" },
    ])
      expect([over, await notifyGoogleLinkConfirmation(container, confirmation, { ...ON, ...over } as NodeJS.ProcessEnv)]).toEqual([over, false])
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("GL-CONFIRM-FAIL: a failed send is false and one log line with the customer id, never the address or the token", async () => {
    deliverShopMail.mockRejectedValue(new TypeError(`vevo@ceg.example.invalid ${TOKEN}`))
    expect(await notifyGoogleLinkConfirmation(container, confirmation, ON)).toBe(false)
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain("cus_1")
    expect(warnings[0]).toContain("TypeError")
    expect(warnings[0]).not.toContain("vevo@ceg.example.invalid")
    expect(warnings[0]).not.toContain(TOKEN)
  })
})

describe("the Google notice of the tie", () => {
  it("GL-LINKED: says whether a password was removed, and where a new one is set", async () => {
    expect(await notifyGoogleLinked(container, linked, ON)).toEqual({ sent: true })
    const mail = deliverShopMail.mock.calls[0][1]
    expect(mail).toMatchObject({ to: "vevo@ceg.example.invalid", template: "google-linked", resource_id: "cus_1" })
    expect(mail.render).toEqual({
      template: "google-linked",
      facts: { password_removed: true, password_url: "https://kirakat.example.test/hu/elfelejtett-jelszo" },
    })
    await notifyGoogleLinked(container, { ...linked, password_removed: false }, ON)
    expect(deliverShopMail.mock.calls[1][1].render.facts.password_removed).toBe(false)
  })

  it("GL-LINKED-KEY: one notice per tie: the same tie keeps its key, another Google identity is another notice", async () => {
    await notifyGoogleLinked(container, linked, ON)
    await notifyGoogleLinked(container, linked, ON)
    await notifyGoogleLinked(container, { ...linked, authIdentityId: "authid_other" }, ON)
    const keys = deliverShopMail.mock.calls.map((call) => call[1].idempotency_key)
    expect(keys[0]).toBe("google-linked:cus_1:authid_google")
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
  })

  it("GL-LINKED-EN-OFF-FAIL: English on request; nothing without the mail switch; a failure is a result, never an error", async () => {
    await notifyGoogleLinked(container, { ...linked, locale: "en" }, EN)
    expect(deliverShopMail.mock.calls[0][1].render.facts.password_url).toBe("https://kirakat.example.test/en-hu/elfelejtett-jelszo")
    expect(await notifyGoogleLinked(container, linked, { ...ON, ACROPORA_WEBSHOP_MAIL: undefined } as NodeJS.ProcessEnv)).toEqual({
      sent: false,
      reason: "mail_off",
    })
    deliverShopMail.mockRejectedValue(new Error("vevo@ceg.example.invalid"))
    expect(await notifyGoogleLinked(container, linked, ON)).toEqual({ sent: false, reason: "failed" })
    expect(warnings.join(" ")).not.toContain("vevo@ceg.example.invalid")
  })
})
