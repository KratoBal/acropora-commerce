/**
 * THE OS'S OLD-UNAS-PASSWORD CHECK (V1 K6, slice 2): `POST <ACROPORA_OS_UNAS_LOGIN_URL>/check` with `{ username, password }`, answering
 * `{ valid: boolean }` (acropora-os #3522).
 *
 * Settings:
 *   ACROPORA_OS_UNAS_LOGIN_URL    the OS endpoint's address up to `.../integrations/webshop-unas-login` (this file adds `/check`)
 *   ACROPORA_OS_UNAS_LOGIN_TOKEN  the service token its guard accepts (Authorization: Bearer), a record of its own
 *
 * ONLY https (the token and a password travel). A boolean `valid` is the only answer taken; anything else, or no answer in time,
 * throws, and the sign-in then fails as it would without the transfer. Nothing of the request is logged.
 */
export type OsUnasLoginConfig = { url: string; token: string }

export const osUnasLoginConfig = (env: NodeJS.ProcessEnv = process.env): OsUnasLoginConfig | null => {
  const url = env.ACROPORA_OS_UNAS_LOGIN_URL?.trim().replace(/\/+$/, "") ?? ""
  const token = env.ACROPORA_OS_UNAS_LOGIN_TOKEN?.trim() ?? ""
  if (!token || !/^https:\/\/[^/\s]+/.test(url)) return null
  return { url, token }
}

type Fetcher = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal; cache?: "no-store" }
) => Promise<{ status: number; json: () => Promise<unknown> }>

export const OS_UNAS_LOGIN_TIMEOUT_MS = 10_000

export class OsUnasLoginUnavailable extends Error {
  constructor(readonly code: string) {
    super(code)
  }
}

export const checkUnasPassword = async (
  config: OsUnasLoginConfig | null,
  username: string,
  password: string,
  fetcher: Fetcher = fetch as unknown as Fetcher,
  timeoutMs = OS_UNAS_LOGIN_TIMEOUT_MS
): Promise<boolean> => {
  if (!config) throw new OsUnasLoginUnavailable("NOT_CONFIGURED")
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  try {
    const response = await fetcher(`${config.url}/check`, {
      method: "POST",
      headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ username, password }),
      signal: abort.signal,
      cache: "no-store",
    })
    if (response.status !== 200) throw new OsUnasLoginUnavailable(`HTTP_${response.status}`)
    const body = (await response.json().catch(() => null)) as { valid?: unknown } | null
    if (!body || typeof body.valid !== "boolean") throw new OsUnasLoginUnavailable("ANSWER_INVALID")
    return body.valid
  } catch (error) {
    if (error instanceof OsUnasLoginUnavailable) throw error
    throw new OsUnasLoginUnavailable("UNREACHABLE")
  } finally {
    clearTimeout(timer)
  }
}
