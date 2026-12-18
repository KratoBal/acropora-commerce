import { BrevoSyncError } from "../../../../modules/newsletter/brevo-client"
import type { BrevoMail } from "../brevo-transactional"
import { notifyUnasClosing } from "../unas-closing-mail"

/*
  WHAT TURNS THIS RED (V1 K6, slice 3; Balázs 2026-12-15: Brevo sends it, before the switch). A closing mail sent without its own
  switch (the text is Balázs's to approve), without the OS renderer, without Brevo's key or a sender, or without the storefront's https
  address; a text built by the shop (the OS renders it); a reset token in the mail (it would be dead days later); the new shop or the
  forgot-password page not handed on, or the day; the shop's test redirect skipped (a test run would mail real customers); a failure
  thrown, or an address in the log.
*/
const ON = {
  ACROPORA_SHOP_ENV: "production",
  ACROPORA_UNAS_CLOSING_MAIL: "on",
  ACROPORA_OS_MAIL_RENDER_URL: "https://os.example.test/render",
  ACROPORA_OS_MAIL_TOKEN: "os-token",
  BREVO_API_KEY: "brevo-key",
  ACROPORA_UNAS_CLOSING_SENDER: "info@example.test",
  ACROPORA_STOREFRONT_URL: "https://kirakat.example.test/",
} as NodeJS.ProcessEnv

const warnings: string[] = []
const render = jest.fn()
const send = jest.fn()
const collect = jest.fn()
const deps = { logger: { warn: (message: string) => warnings.push(message) }, render, send, collect }
const input = { unas_id: "77", to: "vevo@example.hu", name: "Kiss Anna", closes_at: "2027-02-15" }

beforeEach(() => {
  render.mockReset()
  render.mockResolvedValue({ ok: true, subject: "Tárgy", html: "<p>Szöveg</p>", text: "Szöveg", customized: false })
  send.mockReset()
  send.mockResolvedValue(undefined)
  collect.mockReset()
  collect.mockResolvedValue({ id: "tmail_1", kept: true })
  warnings.length = 0
})

describe("notifyUnasClosing", () => {
  it("the OS renders it from the new shop, the forgot-password page and the day, no token; Brevo sends the OS's text", async () => {
    expect(await notifyUnasClosing(deps, input, ON)).toEqual({ sent: true })
    const [request, osConfig] = render.mock.calls[0]
    expect(request).toEqual({
      template: "unas-closing",
      facts_version: expect.any(Number),
      facts: {
        customer_name: "Kiss Anna",
        order_created_at: null,
        locale: "hu",
        order_view_url: null,
        new_shop_url: "https://kirakat.example.test/hu/",
        forgot_password_url: "https://kirakat.example.test/hu/elfelejtett-jelszo",
        closes_at: "2027-02-15",
      },
    })
    expect(osConfig).toEqual({ url: "https://os.example.test/render", token: "os-token" })
    expect(JSON.stringify(request)).not.toContain("token=")
    const [brevo, mail] = send.mock.calls[0] as [unknown, BrevoMail]
    expect(brevo).toMatchObject({ apiKey: "brevo-key", sender: { email: "info@example.test", name: "Acropora" } })
    expect(mail).toEqual({ to: "vevo@example.hu", subject: "Tárgy", html: "<p>Szöveg</p>", text: "Szöveg", tag: "unas-closing" })
  })

  it("the shop's test redirect takes it: on the test shop the mail goes to the redirect address and names who it was meant for", async () => {
    await notifyUnasClosing(deps, input, { ...ON, ACROPORA_WEBSHOP_MAIL_REDIRECT_TO: "teszt@example.test" })
    const mail = send.mock.calls[0][1] as BrevoMail
    expect(mail.to).toBe("teszt@example.test")
    expect(mail.subject).toContain("vevo@example.hu")
    // a redirect that is not one address stops the mail: never the real recipient
    send.mockClear()
    expect(await notifyUnasClosing(deps, input, { ...ON, ACROPORA_WEBSHOP_MAIL_REDIRECT_TO: "a@x.test, b@x.test" })).toEqual({
      sent: false,
      reason: "send_failed",
    })
    expect(send).not.toHaveBeenCalled()
  })

  it("a collecting test shop keeps it, one row per UNAS customer, and Brevo is never asked (task teszt-levelgyujto-commerce)", async () => {
    const { ACROPORA_SHOP_ENV: _production, ...testShop } = ON
    expect(await notifyUnasClosing(deps, input, { ...testShop, ACROPORA_WEBSHOP_MAIL_REDIRECT_TO: "teszt@example.test" })).toEqual({ sent: true })
    expect(send).not.toHaveBeenCalled()
    expect(collect.mock.calls).toEqual([
      [
        {
          template: "unas-closing",
          resource_type: "unas_customer",
          resource_id: "77",
          idempotency_key: "unas-closing:77",
          to: "vevo@example.hu",
          subject: "Tárgy",
          text: "Szöveg",
          html: "<p>Szöveg</p>",
        },
      ],
    ])
  })

  it("sends nothing without its own switch, the OS renderer, Brevo's key or sender, or the storefront address", async () => {
    for (const [env, reason] of [
      [{ ...ON, ACROPORA_UNAS_CLOSING_MAIL: "" }, "switch_off"],
      [{ ...ON, ACROPORA_OS_MAIL_TOKEN: "" }, "os_renderer_off"],
      [{ ...ON, BREVO_API_KEY: "" }, "brevo_off"],
      [{ ...ON, ACROPORA_UNAS_CLOSING_SENDER: "nem cím" }, "brevo_off"],
      [{ ...ON, ACROPORA_STOREFRONT_URL: "http://nem-https.test" }, "no_storefront_url"],
    ] as const)
      expect([reason, await notifyUnasClosing(deps, input, env as NodeJS.ProcessEnv)]).toEqual([reason, { sent: false, reason }])
    expect(render).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it("a failed render or send is a result, never a throw, and its log line names the UNAS id only", async () => {
    render.mockResolvedValueOnce({ ok: false, kind: "permanent", message: "vevo@example.hu" })
    expect(await notifyUnasClosing(deps, input, ON)).toEqual({ sent: false, reason: "render_failed" })
    expect(send).not.toHaveBeenCalled()
    // Brevo's own 4xx is a sure refusal; no answer, a 5xx or anything unknown may have gone out (barracuda 74868)
    send.mockRejectedValueOnce(new BrevoSyncError("BREVO_SEND_FAILED_400"))
    expect(await notifyUnasClosing(deps, input, ON)).toEqual({ sent: false, reason: "send_failed" })
    for (const error of [new BrevoSyncError("BREVO_UNREACHABLE"), new BrevoSyncError("BREVO_SEND_FAILED_502"), new Error("vevo@example.hu bounced")]) {
      send.mockRejectedValueOnce(error)
      expect([error.message, await notifyUnasClosing(deps, input, ON)]).toEqual([error.message, { sent: false, reason: "send_uncertain" }])
    }
    expect(warnings.join("|")).toContain("77")
    expect(warnings.join("|")).not.toContain("vevo@example.hu")
  })
})
