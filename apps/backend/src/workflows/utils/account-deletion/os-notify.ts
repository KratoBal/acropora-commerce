import { errorText } from "../error-text"
/**
 * THE OS IS TOLD THAT A CUSTOMER DELETED THEIR ACCOUNT (acrobot 76152, decision A): the OS then takes the webshop key off its partner, switches
 * its marketing consents off and writes an audit row. The partner itself stays (its invoices are kept 8 years).
 *
 * Settings:
 *   ACROPORA_OS_CUSTOMER_DELETED_URL   the OS endpoint (POST, body `{ customer_id }`)
 *   ACROPORA_OS_MAIL_TOKEN             the existing shop->OS service token (Authorization: Bearer); the OS widens its scope to this one call
 *
 * Without the settings nothing is sent (`skipped`). A failure is `failed`: the caller logs it, the deletion stands.
 */
export type OsNotifyConfig = { url: string; token: string }

export const osCustomerDeletedConfig = (env: NodeJS.ProcessEnv = process.env): OsNotifyConfig | null => {
  const url = env.ACROPORA_OS_CUSTOMER_DELETED_URL?.trim() ?? ""
  const token = env.ACROPORA_OS_MAIL_TOKEN?.trim() ?? ""
  if (!token || !/^https?:\/\/[^/\s]+/.test(url)) return null
  return { url, token }
}

type Fetcher = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }
) => Promise<{ status: number }>

export const OS_NOTIFY_TIMEOUT_MS = 10_000

export const notifyOsCustomerDeleted = async (
  customerId: string,
  config: OsNotifyConfig | null,
  fetcher: Fetcher = fetch as unknown as Fetcher,
  timeoutMs = OS_NOTIFY_TIMEOUT_MS
): Promise<{ result: "sent" | "skipped" | "failed"; status: number | null; message: string | null }> => {
  if (!config) return { result: "skipped", status: null, message: null }
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  try {
    const response = await fetcher(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.token}` },
      body: JSON.stringify({ customer_id: customerId }),
      signal: abort.signal,
    })
    return response.status >= 200 && response.status < 300
      ? { result: "sent", status: response.status, message: null }
      : { result: "failed", status: response.status, message: `Az OS ${response.status} kóddal válaszolt.` }
  } catch (error) {
    return { result: "failed", status: null, message: errorText(error) }
  } finally {
    clearTimeout(timer)
  }
}
