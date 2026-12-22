import { notifyUnasPasswordSetup, unasPasswordSetupReady } from "../unas-password-setup-mail"

/**
 * WHAT TURNS THIS RED: the mail going without its own switch (the closing mail's switch must not open it), a mail with a link that
 * carries a token, or an address in the log.
 */
const ON = {
  ACROPORA_SHOP_ENV: "production",
  ACROPORA_UNAS_PASSWORD_SETUP_MAIL: "on",
  ACROPORA_OS_MAIL_RENDER_URL: "https://os.example.test/render",
  ACROPORA_OS_MAIL_TOKEN: "t".repeat(32),
  BREVO_API_KEY: "key",
  ACROPORA_UNAS_PASSWORD_SETUP_SENDER: "webshop@example.test",
  ACROPORA_STOREFRONT_URL: "https://shop.example.test",
} as unknown as NodeJS.ProcessEnv

const deps = () => {
  const warnings: string[] = []
  return {
    warnings,
    logger: { warn: (line: string) => void warnings.push(line) },
    render: jest.fn(async () => ({ ok: true as const, subject: "Jelszó", text: "szöveg", html: "<p>szöveg</p>" })),
    send: jest.fn(async () => undefined),
    collect: jest.fn(async () => undefined),
  }
}
const INPUT = { unas_id: "77", to: "vevo@example.test", name: "Kiss Anna" }

it("asks the OS for its own template with the forgot-password page and no token, and sends it under its own sender", async () => {
  const d = deps()
  expect(await notifyUnasPasswordSetup(d, INPUT, ON)).toEqual({ sent: true })
  const [request] = d.render.mock.calls[0] as unknown as [{ template: string; facts: Record<string, unknown> }]
  expect(request.template).toBe("unas-password-setup")
  expect(request.facts).toMatchObject({
    customer_name: "Kiss Anna",
    forgot_password_url: "https://shop.example.test/hu/elfelejtett-jelszo",
  })
  expect(d.send).toHaveBeenCalledWith(
    expect.objectContaining({ sender: expect.anything() }),
    expect.objectContaining({ to: "vevo@example.test", tag: "unas-password-setup" })
  )
})

it("goes nowhere without its own switch, whatever the closing mail's says", async () => {
  const env = { ...ON, ACROPORA_UNAS_PASSWORD_SETUP_MAIL: "", ACROPORA_UNAS_CLOSING_MAIL: "on", ACROPORA_UNAS_CLOSING_SENDER: "info@example.test" }
  expect(unasPasswordSetupReady(env)).toEqual({ sent: false, reason: "switch_off" })
  const d = deps()
  expect(await notifyUnasPasswordSetup(d, INPUT, env)).toEqual({ sent: false, reason: "switch_off" })
  expect(d.render).not.toHaveBeenCalled()
  expect(d.send).not.toHaveBeenCalled()
})

it("an OS that does not know the template yet sends nothing, and the log names the UNAS id only", async () => {
  const d = deps()
  d.render.mockResolvedValueOnce({ ok: false, kind: "unknown_template" } as never)
  expect(await notifyUnasPasswordSetup(d, INPUT, ON)).toEqual({ sent: false, reason: "render_failed" })
  expect(d.send).not.toHaveBeenCalled()
  expect(d.warnings.join("|")).toContain("77")
  expect(d.warnings.join("|")).not.toContain("example.test")
})
