const deliverShopMail = jest.fn()
jest.mock("../deliver", () => ({
  deliverShopMail: (...args: unknown[]) => deliverShopMail(...args),
}))

import { notifyUnasClosing } from "../unas-closing-mail"

/*
  WHAT TURNS THIS RED (V1 K6, slice 3). A closing mail sent without its own switch (the text is Balázs's to approve), with the mail
  switch or the renderer off, or without the storefront's https address; a text built by the shop (the OS renders it); a reset token in
  the mail (it would be dead days later); a link to another page; the day not handed on; more than one mail per customer (the key); an
  address in the log.
*/
const ON = {
  ACROPORA_UNAS_CLOSING_MAIL: "on",
  ACROPORA_WEBSHOP_MAIL: "on",
  GMAIL_WEBSHOP_CLIENT_ID: "id",
  GMAIL_WEBSHOP_CLIENT_SECRET: "secret",
  GMAIL_WEBSHOP_REFRESH_TOKEN: "refresh",
  ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
  ACROPORA_STOREFRONT_URL: "https://kirakat.example.test/",
} as NodeJS.ProcessEnv

const warnings: string[] = []
const container = { resolve: () => ({ warn: (message: string) => warnings.push(message) }) } as never
const input = { customer_id: "cus_1", to: "vevo@example.hu", name: "Kiss Anna", language: "hu", closes_at: "2027-02-15" }

beforeEach(() => {
  deliverShopMail.mockReset()
  deliverShopMail.mockResolvedValue({ sent: true })
  warnings.length = 0
})

describe("notifyUnasClosing", () => {
  it("hands the OS the forgot-password page and the day, no token, one key per customer, the account's own common facts", async () => {
    expect(await notifyUnasClosing(container, input, ON)).toEqual({ sent: true })
    const mail = deliverShopMail.mock.calls[0][1]
    expect(mail).toMatchObject({
      to: "vevo@example.hu",
      template: "unas-closing",
      idempotency_key: "unas-closing:cus_1",
      resource_id: "cus_1",
      content: { subject: "", text: "", html: "" },
    })
    expect(mail.render).toEqual({
      template: "unas-closing",
      facts: { forgot_password_url: "https://kirakat.example.test/hu/elfelejtett-jelszo", closes_at: "2027-02-15" },
    })
    expect(JSON.stringify(mail.render)).not.toContain("token")
    expect(mail.common).toEqual({ customer_name: "Kiss Anna", order_created_at: null, locale: "hu", order_view_url: null })
  })

  it("sends nothing without its own switch, the mail switch, the OS renderer or the storefront address", async () => {
    for (const [env, reason] of [
      [{ ...ON, ACROPORA_UNAS_CLOSING_MAIL: "" }, "switch_off"],
      [{ ...ON, ACROPORA_WEBSHOP_MAIL: "" }, "mail_off"],
      [{ ...ON, ACROPORA_WEBSHOP_MAIL_RENDERER: "" }, "os_renderer_off"],
      [{ ...ON, ACROPORA_STOREFRONT_URL: "http://nem-https.test" }, "no_storefront_url"],
    ] as const)
      expect([reason, await notifyUnasClosing(container, input, env as NodeJS.ProcessEnv)]).toEqual([reason, { sent: false, reason }])
    expect(deliverShopMail).not.toHaveBeenCalled()
  })

  it("a failure is a result, never a throw, and its log line names the customer id only", async () => {
    deliverShopMail.mockRejectedValueOnce(new Error("vevo@example.hu bounced"))
    expect(await notifyUnasClosing(container, input, ON)).toEqual({ sent: false, reason: "failed" })
    expect(warnings.join("|")).toContain("cus_1")
    expect(warnings.join("|")).not.toContain("vevo@example.hu")
  })
})
