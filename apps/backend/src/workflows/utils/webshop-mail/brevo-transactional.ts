import { BrevoSyncError, DEFAULT_BREVO_API_URL } from "../../../modules/newsletter/brevo-client"

/**
 * ONE MAIL THROUGH BREVO'S TRANSACTIONAL API (V1 K6; Balázs 2026-12-15: the old shop's closing mail goes through Brevo, before the
 * switch). On the plain `fetch`, like the newsletter's contact client (no SDK). The key goes in the `api-key` header and nowhere else;
 * an error carries only a code, never the provider's text (it can quote the address).
 *
 *   send   POST /smtp/email { sender: { email, name }, to: [{ email }], subject, htmlContent, textContent, tags }   201 { messageId }
 *
 * NOT MEASURED YET: today's key has no "Transactional emails" right (acrobot 74063: Contacts and Webhooks only), and the sender address
 * must be a sender Brevo has verified. Both are on Balázs's list; until then the script only plans.
 */
const REQUEST_TIMEOUT_MS = 15_000
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type BrevoTransactionalConfig = { apiKey: string; apiUrl: string; sender: { email: string; name: string } }

/** The key and the sender, from the environment. `null` when either is missing or the sender is not one address. */
export const brevoTransactionalConfig = (
  senderEnv: string,
  env: NodeJS.ProcessEnv = process.env
): BrevoTransactionalConfig | null => {
  const apiKey = (env.BREVO_API_KEY ?? "").trim()
  const sender = (env[senderEnv] ?? "").trim()
  if (!apiKey || !EMAIL_RX.test(sender)) return null
  return { apiKey, apiUrl: (env.BREVO_API_URL ?? "").trim() || DEFAULT_BREVO_API_URL, sender: { email: sender, name: "Acropora" } }
}

export type BrevoMail = { to: string; subject: string; html: string; text: string; tag: string }

export const sendBrevoMail = async (
  config: BrevoTransactionalConfig,
  mail: BrevoMail,
  fetchImpl: typeof fetch = fetch
): Promise<void> => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let response: Response
  try {
    response = await fetchImpl(`${config.apiUrl}/smtp/email`, {
      method: "POST",
      headers: { "api-key": config.apiKey, accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({
        sender: config.sender,
        to: [{ email: mail.to }],
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
        tags: [mail.tag],
      }),
      signal: controller.signal,
    })
  } catch (cause) {
    throw new BrevoSyncError("BREVO_UNREACHABLE", { cause })
  } finally {
    clearTimeout(timer)
  }
  // only a 201 is a mail Brevo took; a 401 or 403 is the key or its rights (no transactional right yet), a 400 the sender or the body
  if (response.status !== 201) throw new BrevoSyncError(`BREVO_SEND_FAILED_${response.status}`)
}

/**
 * WHETHER BREVO MAY HAVE TAKEN THE MAIL ANYWAY (barracuda 74868): no answer (no connection, a timeout) or a 5xx says nothing about the mail,
 * which may have gone out. A 4xx is a sure refusal (429 included: the request was not taken). Anything that is not Brevo's own coded
 * failure is unknown too: the safe reading of a bulk outgoing mail is "maybe sent", never "send again".
 */
export const brevoSendUncertain = (error: unknown): boolean => {
  const code = error instanceof BrevoSyncError ? error.code : ""
  const status = /^BREVO_SEND_FAILED_(\d{3})$/.exec(code)?.[1]
  return !(status && Number(status) >= 400 && Number(status) < 500)
}
