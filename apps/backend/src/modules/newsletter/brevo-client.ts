/**
 * A THIN BREVO CLIENT FOR THE NEWSLETTER LIST (card 33d257e5, S1), on the plain `fetch`, the way the Gmail client is (no SDK, no new
 * dependency). The key goes in the `api-key` header and nowhere else: it is never logged, and an error carries only a code, never the
 * provider's text (it can quote the address).
 *
 * NOT MEASURED YET (the plan's [NEM MÉRT]): the endpoints and answers below are Brevo's documented v3 contacts API as known when this was
 * written; the first run with the test key (a separate list, the fleet's own test addresses) measures them before the switch goes on.
 *   upsert   POST /contacts { email, listIds: [list], updateEnabled: true[, emailBlacklisted: false] }   201 created, 204 updated
 *   remove   POST /contacts/lists/{list}/contacts/remove { emails: [email] }                         201; a 400 is ALSO
 *            what Brevo says when the address is not on the list. A 400 is NOT taken as done on its face (a leaving that is
 *            silently not done would keep mailing someone who left): the contact is read back (GET /contacts/{email}), and only
 *            "no such contact" or "not on this list" counts as done.
 *
 * A 201 WHOSE OWN BODY NAMES THE ADDRESS AS A FAILURE (`contacts.failure`, when Brevo sends one) is not a leaving:
 * `BREVO_REMOVE_REFUSED_201`, retried by the sync's backoff. A 201 is NOT read back at once, on purpose: measured on the test key
 * 2026-12-17 (K18, acrobot 76365), Brevo applied a removal about 40 seconds after answering it, so an immediate read-back would still see
 * the address on the list and turn a good leaving into a false failure and a retry.
 */

const REQUEST_TIMEOUT_MS = 15_000

export const DEFAULT_BREVO_API_URL = "https://api.brevo.com/v3"

export type BrevoClientConfig = {
  apiKey: string
  listId: number
  apiUrl: string
}

export class BrevoSyncError extends Error {
  readonly cause?: unknown

  constructor(
    readonly code: string,
    options?: { cause?: unknown }
  ) {
    super(code)
    this.name = "BrevoSyncError"
    this.cause = options?.cause
  }
}

export class BrevoClient {
  constructor(
    private readonly config: BrevoClientConfig,
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  /** The address on the list. `unblock`: lift a Brevo block too, only on a FRESH confirmation (`brevoSyncAction`). */
  async upsertContact(email: string, unblock: boolean): Promise<void> {
    const response = await this.call("/contacts", {
      email,
      listIds: [this.config.listId],
      updateEnabled: true,
      ...(unblock ? { emailBlacklisted: false } : {}),
    })
    if (response.status === 201 || response.status === 204) return
    throw this.failure("UPSERT", response.status)
  }

  /**
   * The address off the list. A 201/204 is done. A 400 or 404 may mean "not on the list" (the state we want) or a real refusal, so the
   * contact is read back, and only an absent contact or one not on this list counts as done.
   */
  async removeFromList(email: string): Promise<void> {
    const response = await this.call(`/contacts/lists/${this.config.listId}/contacts/remove`, { emails: [email] })
    if (response.status === 201 || response.status === 204) {
      // the answer's own word first, when it has one: an address listed as a failure is a refusal
      const body = (await response.json().catch(() => null)) as { contacts?: { failure?: unknown } } | null
      const failed = body?.contacts?.failure
      if (Array.isArray(failed) && failed.some((x) => typeof x === "string" && x.toLowerCase() === email.toLowerCase())) {
        // nothing was removed, so nothing is pending: a read-back now is sound, and an address already off the list is done
        // (barracuda 76373: otherwise such an answer would be retried until the row is dead)
        if (!(await this.onList(email))) return
        throw new BrevoSyncError(`BREVO_REMOVE_REFUSED_${response.status}`)
      }
      // no read-back here: Brevo applies a removal some seconds after answering it (measured 2026-12-17), see above
      return
    }
    if ((response.status === 400 || response.status === 404) && !(await this.onList(email))) return
    throw this.failure("REMOVE", response.status)
  }

  /** Whether the address is on the newsletter list now, read from Brevo itself. A contact Brevo does not know is not on it. */
  private async onList(email: string): Promise<boolean> {
    return (await this.contactState(email)).onList
  }

  /**
   * THE CONTACT AS BREVO HAS IT NOW (S2: the webhook's claim is checked against this, never taken on its word). `exists: false` when Brevo
   * does not know the address. `blocked`: Brevo's own block on the address (`emailBlacklisted`), which a campaign's leaving sets.
   */
  async contactState(email: string): Promise<{ exists: boolean; onList: boolean; blocked: boolean }> {
    const response = await this.call(`/contacts/${encodeURIComponent(email)}`, undefined, "GET")
    if (response.status === 404) return { exists: false, onList: false, blocked: false }
    if (!response.ok) throw this.failure("READ", response.status)
    const body = (await response.json().catch(() => null)) as { listIds?: unknown; emailBlacklisted?: unknown } | null
    if (!body || !Array.isArray(body.listIds)) throw this.failure("READ", response.status)
    // only an explicit `true` is a block: a missing field never turns into a recorded leaving
    return { exists: true, onList: body.listIds.includes(this.config.listId), blocked: body.emailBlacklisted === true }
  }

  private failure(what: string, status: number): BrevoSyncError {
    // 429 and 5xx are worth another try; a 401 or 403 is the key or its rights, and stays until someone fixes it
    return new BrevoSyncError(`BREVO_${what}_FAILED_${status}`)
  }

  private async call(path: string, body: unknown, method: "POST" | "GET" = "POST"): Promise<Response> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      return await this.fetchImpl(`${this.config.apiUrl}${path}`, {
        method,
        headers: {
          "api-key": this.config.apiKey,
          accept: "application/json",
          ...(method === "POST" ? { "content-type": "application/json" } : {}),
        },
        ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      })
    } catch (cause) {
      throw new BrevoSyncError("BREVO_UNREACHABLE", { cause })
    } finally {
      clearTimeout(timer)
    }
  }
}

/**
 * THE SWITCH AND THE KEY, from the environment. `null`: the sync is off (the switch is not `on`, or the key or the list id is missing or
 * malformed), and the job does nothing. The values are never returned in a diagnostic, only whether they are there.
 */
export const brevoClientConfig = (env: NodeJS.ProcessEnv = process.env): BrevoClientConfig | null => {
  if ((env.ACROPORA_BREVO_SYNC ?? "").trim() !== "on") return null
  const apiKey = (env.BREVO_API_KEY ?? "").trim()
  const listId = Number((env.BREVO_NEWSLETTER_LIST_ID ?? "").trim())
  if (!apiKey || !Number.isInteger(listId) || listId <= 0) return null
  return { apiKey, listId, apiUrl: (env.BREVO_API_URL ?? "").trim() || DEFAULT_BREVO_API_URL }
}
