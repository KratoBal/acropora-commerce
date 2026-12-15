import { BrevoSyncError } from "../../../../modules/newsletter/brevo-client"
import { brevoSendUncertain, brevoTransactionalConfig, sendBrevoMail } from "../brevo-transactional"

/*
  WHAT TURNS THIS RED (V1 K6, the closing mail through Brevo). The key anywhere but the api-key header; the mail's fields not where Brevo
  reads them; anything but a 201 taken as sent; the provider's text in the error (it can quote the address); a config without the key or
  with a sender that is not one address. Everything is made up.
*/
const config = { apiKey: "k-123", apiUrl: "https://brevo.example.test/v3", sender: { email: "info@example.test", name: "Acropora" } }
const mail = { to: "vevo@example.hu", subject: "Tárgy", html: "<p>h</p>", text: "t", tag: "unas-closing" }

describe("sendBrevoMail", () => {
  it("one POST to /smtp/email, the key only in its header, the mail in Brevo's fields; a 201 is sent", async () => {
    const calls: [string, RequestInit][] = []
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push([url, init])
      return new Response(JSON.stringify({ messageId: "<m@x>" }), { status: 201 })
    }) as unknown as typeof fetch
    await sendBrevoMail(config, mail, fetchImpl)
    const [url, init] = calls[0]!
    expect(url).toBe("https://brevo.example.test/v3/smtp/email")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>)["api-key"]).toBe("k-123")
    const body = JSON.parse(String(init.body))
    expect(body).toEqual({
      sender: { email: "info@example.test", name: "Acropora" },
      to: [{ email: "vevo@example.hu" }],
      subject: "Tárgy",
      htmlContent: "<p>h</p>",
      textContent: "t",
      tags: ["unas-closing"],
    })
    expect(String(init.body)).not.toContain("k-123")
  })

  it("anything but a 201 is a failure with a code only, never the provider's text", async () => {
    for (const status of [200, 202, 400, 401, 429, 500]) {
      const fetchImpl = (async () => new Response('{"message":"vevo@example.hu is invalid"}', { status })) as unknown as typeof fetch
      const error = await sendBrevoMail(config, mail, fetchImpl).catch((e: unknown) => e)
      expect(error).toBeInstanceOf(BrevoSyncError)
      expect((error as Error).message).toBe(`BREVO_SEND_FAILED_${status}`)
    }
    const down = (async () => {
      throw new Error("ECONNREFUSED vevo@example.hu")
    }) as unknown as typeof fetch
    expect(((await sendBrevoMail(config, mail, down).catch((e: unknown) => e)) as Error).message).toBe("BREVO_UNREACHABLE")
  })

  it("the config needs the key and one sender address", () => {
    const env = { BREVO_API_KEY: "k", ACROPORA_UNAS_CLOSING_SENDER: "info@example.test" } as NodeJS.ProcessEnv
    expect(brevoTransactionalConfig("ACROPORA_UNAS_CLOSING_SENDER", env)).toEqual({
      apiKey: "k",
      apiUrl: "https://api.brevo.com/v3",
      sender: { email: "info@example.test", name: "Acropora" },
    })
    expect(brevoTransactionalConfig("ACROPORA_UNAS_CLOSING_SENDER", { ...env, BREVO_API_KEY: "" })).toBeNull()
    expect(brevoTransactionalConfig("ACROPORA_UNAS_CLOSING_SENDER", { ...env, ACROPORA_UNAS_CLOSING_SENDER: "a@x.test b@x.test" })).toBeNull()
  })
})

describe("brevoSendUncertain", () => {
  it("only Brevo's own 4xx is a sure refusal; no answer, a 5xx and anything unknown may have gone out", () => {
    for (const code of ["BREVO_SEND_FAILED_400", "BREVO_SEND_FAILED_401", "BREVO_SEND_FAILED_429"])
      expect([code, brevoSendUncertain(new BrevoSyncError(code))]).toEqual([code, false])
    for (const code of ["BREVO_UNREACHABLE", "BREVO_SEND_FAILED_500", "BREVO_SEND_FAILED_503", "BREVO_SEND_FAILED_200"])
      expect([code, brevoSendUncertain(new BrevoSyncError(code))]).toEqual([code, true])
    expect(brevoSendUncertain(new Error("BREVO_SEND_FAILED_400"))).toBe(true)
  })
})
