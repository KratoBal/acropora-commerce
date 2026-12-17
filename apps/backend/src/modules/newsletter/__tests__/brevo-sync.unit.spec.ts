import { BrevoClient, BrevoSyncError, brevoClientConfig } from "../brevo-client"
import { brevoSyncAction, brevoSyncBackoffMinutes, BREVO_SYNC_MAX_ATTEMPTS } from "../brevo-sync"

/*
  THE BREVO COPY'S CLIENT AND RULE (card 33d257e5, S1). WHAT TURNS THIS RED: the key outside its header or in an error; a block lifted on
  anything but a fresh confirmation; a leaving taken as done when Brevo still has the address on the list; a switch that runs without the
  key or the list.
*/

const CONFIG = { apiKey: "xkeysib-test-key", listId: 7, apiUrl: "https://brevo.example.test/v3" }

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown }

const fakeFetch = (answers: Array<{ status: number; body?: unknown } | Error>) => {
  const calls: Call[] = []
  const fetchImpl = jest.fn(async (url: string, init: RequestInit) => {
    calls.push({
      url,
      method: String(init.method),
      headers: init.headers as Record<string, string>,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    const answer = answers.shift()
    if (!answer) throw new Error("no answer left")
    if (answer instanceof Error) throw answer
    return {
      status: answer.status,
      ok: answer.status >= 200 && answer.status < 300,
      json: async () => answer.body,
    } as Response
  })
  return { calls, fetchImpl: fetchImpl as unknown as typeof fetch }
}

const codeOf = async (promise: Promise<unknown>) => {
  try {
    await promise
    return "OK"
  } catch (error) {
    return error instanceof BrevoSyncError ? error.code : `OTHER:${String(error)}`
  }
}

describe("BrevoClient", () => {
  it("upserts to the newsletter's own list, the key only in its header, and lifts a block only when asked", async () => {
    const f = fakeFetch([{ status: 201 }, { status: 204 }])
    const client = new BrevoClient(CONFIG, f.fetchImpl)
    await client.upsertContact("vevo@example.test", false)
    await client.upsertContact("vevo@example.test", true)
    expect(f.calls.map((c) => [c.method, c.url, c.headers["api-key"], c.body])).toEqual([
      ["POST", "https://brevo.example.test/v3/contacts", "xkeysib-test-key", { email: "vevo@example.test", listIds: [7], updateEnabled: true }],
      [
        "POST",
        "https://brevo.example.test/v3/contacts",
        "xkeysib-test-key",
        { email: "vevo@example.test", listIds: [7], updateEnabled: true, emailBlacklisted: false },
      ],
    ])
  })

  it("a failure is a code only: no provider text, no address, no key", async () => {
    const f = fakeFetch([{ status: 429, body: { message: "vevo@example.test too many" } }, new Error("socket hang up")])
    const client = new BrevoClient(CONFIG, f.fetchImpl)
    const errors: unknown[] = []
    for (const call of [client.upsertContact("vevo@example.test", false), client.upsertContact("vevo@example.test", false)])
      await call.catch((error) => errors.push(error))
    expect(errors.map((e) => (e as BrevoSyncError).code)).toEqual(["BREVO_UPSERT_FAILED_429", "BREVO_UNREACHABLE"])
    for (const e of errors) expect((e as Error).message).not.toMatch(/vevo@|xkeysib/)
  })

  it("a leaving: a 201 is done unless its body names the address as a failure; a 400 only when Brevo reads back it is off the list", async () => {
    // no immediate read-back after a 201: Brevo applies the removal some seconds later (measured 2026-12-17), a read-back would see it on
    const done = fakeFetch([{ status: 201 }])
    expect(await codeOf(new BrevoClient(CONFIG, done.fetchImpl).removeFromList("vevo@example.test"))).toBe("OK")
    expect(done.calls).toHaveLength(1)
    const named = fakeFetch([{ status: 201, body: { contacts: { success: ["vevo@example.test"], failure: [] } } }])
    expect(await codeOf(new BrevoClient(CONFIG, named.fetchImpl).removeFromList("vevo@example.test"))).toBe("OK")
    // a 201 whose body names the address (in any case) as a failure, while Brevo still has it on the list, is a refusal, retried
    const refused = fakeFetch([
      { status: 201, body: { contacts: { success: [], failure: ["Vevo@example.test"] } } },
      { status: 200, body: { listIds: [7] } },
    ])
    expect(await codeOf(new BrevoClient(CONFIG, refused.fetchImpl).removeFromList("vevo@example.test"))).toBe(
      "BREVO_REMOVE_REFUSED_201"
    )
    // ... but the same answer for an address already off the list (or no contact) is done, not retried until dead (barracuda 76373)
    const alreadyOff = fakeFetch([
      { status: 201, body: { contacts: { success: [], failure: ["vevo@example.test"] } } },
      { status: 200, body: { listIds: [2] } },
    ])
    expect(await codeOf(new BrevoClient(CONFIG, alreadyOff.fetchImpl).removeFromList("vevo@example.test"))).toBe("OK")
    const noContact = fakeFetch([{ status: 201, body: { contacts: { failure: ["vevo@example.test"] } } }, { status: 404 }])
    expect(await codeOf(new BrevoClient(CONFIG, noContact.fetchImpl).removeFromList("vevo@example.test"))).toBe("OK")

    const gone = fakeFetch([{ status: 400 }, { status: 404 }])
    expect(await codeOf(new BrevoClient(CONFIG, gone.fetchImpl).removeFromList("vevo@example.test"))).toBe("OK")
    expect(gone.calls[1]).toMatchObject({ method: "GET", url: "https://brevo.example.test/v3/contacts/vevo%40example.test" })

    const offList = fakeFetch([{ status: 400 }, { status: 200, body: { listIds: [2] } }])
    expect(await codeOf(new BrevoClient(CONFIG, offList.fetchImpl).removeFromList("vevo@example.test"))).toBe("OK")

    // still on the list: the leaving is NOT done, and is retried
    const stillOn = fakeFetch([{ status: 400 }, { status: 200, body: { listIds: [2, 7] } }])
    expect(await codeOf(new BrevoClient(CONFIG, stillOn.fetchImpl).removeFromList("vevo@example.test"))).toBe(
      "BREVO_REMOVE_FAILED_400"
    )
    // the read-back itself failing is not "done" either
    const unreadable = fakeFetch([{ status: 400 }, { status: 503 }])
    expect(await codeOf(new BrevoClient(CONFIG, unreadable.fetchImpl).removeFromList("vevo@example.test"))).toBe(
      "BREVO_READ_FAILED_503"
    )
  })
})

describe("BrevoClient.contactState (S2: the webhook's claim is checked against this)", () => {
  it("reads the contact with the key in its header: on the list, and blocked only on an explicit true", async () => {
    const f = fakeFetch([
      { status: 200, body: { listIds: [3, 7], emailBlacklisted: true } },
      { status: 200, body: { listIds: [3], emailBlacklisted: false } },
      { status: 200, body: { listIds: [7] } },
      { status: 404 },
    ])
    const client = new BrevoClient(CONFIG, f.fetchImpl)
    expect(await client.contactState("Vevo+x@example.test")).toEqual({ exists: true, onList: true, blocked: true })
    expect(await client.contactState("vevo@example.test")).toEqual({ exists: true, onList: false, blocked: false })
    expect(await client.contactState("vevo@example.test")).toEqual({ exists: true, onList: true, blocked: false })
    expect(await client.contactState("vevo@example.test")).toEqual({ exists: false, onList: false, blocked: false })
    expect(f.calls[0]).toMatchObject({
      method: "GET",
      url: "https://brevo.example.test/v3/contacts/Vevo%2Bx%40example.test",
      headers: expect.objectContaining({ "api-key": "xkeysib-test-key" }),
    })
  })

  it("an unreadable or failed answer is an error with a code, never a state", async () => {
    expect(await codeOf(new BrevoClient(CONFIG, fakeFetch([{ status: 200, body: { emailBlacklisted: true } }]).fetchImpl).contactState("v@example.test"))).toBe(
      "BREVO_READ_FAILED_200"
    )
    expect(await codeOf(new BrevoClient(CONFIG, fakeFetch([{ status: 401 }]).fetchImpl).contactState("v@example.test"))).toBe(
      "BREVO_READ_FAILED_401"
    )
    expect(await codeOf(new BrevoClient(CONFIG, fakeFetch([new Error("ECONNRESET")]).fetchImpl).contactState("v@example.test"))).toBe(
      "BREVO_UNREACHABLE"
    )
  })
})

describe("brevoClientConfig", () => {
  it("runs only with the switch exactly on, a key and a positive list id", () => {
    const env = { ACROPORA_BREVO_SYNC: "on", BREVO_API_KEY: "k", BREVO_NEWSLETTER_LIST_ID: "7" } as NodeJS.ProcessEnv
    expect(brevoClientConfig(env)).toEqual({ apiKey: "k", listId: 7, apiUrl: "https://api.brevo.com/v3" })
    for (const off of [
      { ...env, ACROPORA_BREVO_SYNC: "" },
      { ...env, ACROPORA_BREVO_SYNC: "true" },
      { ...env, BREVO_API_KEY: " " },
      { ...env, BREVO_NEWSLETTER_LIST_ID: "" },
      { ...env, BREVO_NEWSLETTER_LIST_ID: "lista" },
      { ...env, BREVO_NEWSLETTER_LIST_ID: "0" },
    ])
      expect(brevoClientConfig(off as NodeJS.ProcessEnv)).toBeNull()
  })
})

describe("brevoSyncAction", () => {
  it("the state decides: confirmed is on the list, anything else off it", () => {
    expect(brevoSyncAction(null)).toEqual({ kind: "remove" })
    for (const status of ["pending", "unsubscribed"])
      expect(brevoSyncAction({ status, confirmed_at: new Date(), unsubscribed_at: null })).toEqual({ kind: "remove" })
    expect(brevoSyncAction({ status: "confirmed", confirmed_at: new Date(), unsubscribed_at: null })).toEqual({
      kind: "upsert",
      unblock: false,
    })
  })

  it("a block is lifted ONLY by a confirmation later than the last leaving (barracuda 73993, 4)", () => {
    const left = "2026-12-10T10:00:00.000Z"
    expect(brevoSyncAction({ status: "confirmed", confirmed_at: "2026-12-12T10:00:00.000Z", unsubscribed_at: left })).toEqual({
      kind: "upsert",
      unblock: true,
    })
    // an old confirmation with a later leaving on the row: no lift (a name change or a re-sync is not a new yes)
    expect(brevoSyncAction({ status: "confirmed", confirmed_at: "2026-12-01T10:00:00.000Z", unsubscribed_at: left })).toEqual({
      kind: "upsert",
      unblock: false,
    })
  })
})

describe("brevoSyncBackoffMinutes", () => {
  it("waits 1, 2, 4, 8, 16, then at most 30 minutes, and gives up after the last attempt", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(brevoSyncBackoffMinutes)).toEqual([1, 2, 4, 8, 16, 30, 30])
    expect(BREVO_SYNC_MAX_ATTEMPTS).toBe(8)
  })
})
