import { NEWSLETTER_MODULE } from "../../../modules/newsletter"
import {
  brevoWebhookAuthorized,
  brevoWebhookLeavings,
  brevoWebhookSurgeLimit,
  handleBrevoNewsletterWebhook,
} from "../brevo-newsletter-webhook"

/*
  WHAT TURNS THIS RED (card 33d257e5, S2; barracuda's conditions 6-10): a leaving recorded on the call's word, without Brevo confirming
  it; the secret taken from the URL or compared loosely; the endpoint answering without a secret configured; the call signing anyone up
  or touching a pending or left subscriber; an unknown address answered differently or logged; the surge not stopping it; a Brevo
  failure turning into a recorded leaving.
*/
const SECRET = "s".repeat(40)
const ENV = {
  BREVO_WEBHOOK_SECRET: SECRET,
  ACROPORA_BREVO_SYNC: "on",
  BREVO_API_KEY: "xkeysib-test",
  BREVO_NEWSLETTER_LIST_ID: "7",
} as NodeJS.ProcessEnv
const AUTH = { authorization: `Bearer ${SECRET}` }
const NOW = new Date("2026-12-15T16:00:00.000Z")

type Sub = { id: string; email: string; status: string; unsubscribed_via?: string; unsubscribed_at?: Date }
type Sync = { subscriber_id: string; dirty_at: Date | null; synced_action: string | null }
type State = { exists: boolean; onList: boolean; blocked: boolean }

const world = (opts: { subs?: Sub[]; syncs?: Sync[]; state?: State | Error; leftLastHour?: number; confirmed?: number } = {}) => {
  const subs = opts.subs ?? [{ id: "nlsub_1", email: "anna@example.test", status: "confirmed" }]
  const unsubscribeViaBrevo = jest.fn(async (id: string) => {
    const row = subs.find((s) => s.id === id)
    if (!row || row.status !== "confirmed") return false
    row.status = "unsubscribed"
    return true
  })
  const warn = jest.fn()
  const newsletter = {
    listNewsletterSubscribers: jest.fn(async (filters: { email: string }) => subs.filter((s) => s.email === filters.email)),
    listAndCountNewsletterSubscribers: jest.fn(async (filters: Record<string, unknown>) =>
      filters.unsubscribed_via ? [[], opts.leftLastHour ?? 0] : [[], opts.confirmed ?? 300]
    ),
    listNewsletterBrevoSyncs: jest.fn(async (filters: { subscriber_id: string }) =>
      (opts.syncs ?? [{ subscriber_id: "nlsub_1", dirty_at: null, synced_action: "upsert" }]).filter(
        (s) => s.subscriber_id === filters.subscriber_id
      )
    ),
    unsubscribeViaBrevo,
  }
  const container = {
    resolve: (key: string) => {
      if (key === NEWSLETTER_MODULE) return newsletter
      if (key === "logger") return { warn }
      throw new Error(`unexpected ${key}`)
    },
  } as never
  const contactState = jest.fn(async () => {
    if (opts.state instanceof Error) throw opts.state
    return opts.state ?? { exists: true, onList: true, blocked: true }
  })
  const call = (body: unknown, headers: Record<string, unknown> = AUTH, env: NodeJS.ProcessEnv = ENV) =>
    handleBrevoNewsletterWebhook(container, headers, body, env, NOW, () => ({ contactState }))
  return { call, subs, newsletter, unsubscribeViaBrevo, contactState, warn }
}

const leaving = (email = "anna@example.test", event = "unsubscribed") => ({ event, email })

describe("brevoWebhookAuthorized", () => {
  it("takes the secret from the bearer header or the own header, exactly", () => {
    expect(brevoWebhookAuthorized({ authorization: `Bearer ${SECRET}` }, SECRET)).toBe(true)
    expect(brevoWebhookAuthorized({ "x-acropora-webhook-secret": SECRET }, SECRET)).toBe(true)
    expect(brevoWebhookAuthorized({ authorization: `Bearer ${SECRET}x` }, SECRET)).toBe(false)
    expect(brevoWebhookAuthorized({ authorization: `Bearer ${SECRET.slice(1)}` }, SECRET)).toBe(false)
    expect(brevoWebhookAuthorized({ authorization: "Bearer " }, SECRET)).toBe(false)
    expect(brevoWebhookAuthorized({}, SECRET)).toBe(false)
  })
})

describe("brevoWebhookLeavings", () => {
  it("takes only the leaving events' addresses, lowercased, once, from one event or a list", () => {
    expect(brevoWebhookLeavings(leaving("Anna@Example.test"))).toEqual(["anna@example.test"])
    expect(
      brevoWebhookLeavings([
        leaving("a@example.test", "unsubscribed"),
        leaving("b@example.test", "hardBounce"),
        leaving("c@example.test", "spam"),
        leaving("A@example.test", "hard_bounce"),
        leaving("d@example.test", "listAddition"),
        leaving("e@example.test", "contact_deleted"),
        { event: "unsubscribed" },
        { event: "unsubscribed", email: "nem-cim" },
        "szoveg",
        null,
      ])
    ).toEqual(["a@example.test", "b@example.test", "c@example.test"])
    expect(brevoWebhookLeavings(null)).toEqual([])
  })

  it("takes at most 50 addresses from one call", () => {
    expect(brevoWebhookLeavings(Array.from({ length: 80 }, (_, i) => leaving(`x${i}@example.test`)))).toHaveLength(50)
  })
})

describe("brevoWebhookSurgeLimit", () => {
  it("is 5 % of the confirmed, at least 5", () => {
    expect([0, 40, 100, 283, 1000].map(brevoWebhookSurgeLimit)).toEqual([5, 5, 5, 15, 50])
  })
})

describe("handleBrevoNewsletterWebhook", () => {
  it("is off (404) without a secret of at least 32 characters, and touches nothing", async () => {
    for (const secret of [undefined, "", "rovid"]) {
      const w = world()
      const out = await w.call(leaving(), AUTH, { ...ENV, BREVO_WEBHOOK_SECRET: secret })
      expect([secret, out.status]).toEqual([secret, 404])
      expect(w.newsletter.listNewsletterSubscribers).not.toHaveBeenCalled()
    }
  })

  it("answers 401 to a wrong or missing secret and touches nothing; the secret in the URL does not count", async () => {
    for (const headers of [{}, { authorization: "Bearer rossz" }, { "x-acropora-webhook-secret": "rossz" }]) {
      const w = world()
      expect((await w.call(leaving(), headers)).status).toBe(401)
      expect(w.newsletter.listNewsletterSubscribers).not.toHaveBeenCalled()
    }
  })

  it("answers 503 without the sync's key or list (nothing can be checked against Brevo) and records nothing", async () => {
    const w = world()
    expect((await w.call(leaving(), AUTH, { ...ENV, BREVO_API_KEY: "" })).status).toBe(503)
    expect(w.unsubscribeViaBrevo).not.toHaveBeenCalled()
  })

  it("records a leaving that Brevo confirms with its block", async () => {
    const w = world({ state: { exists: true, onList: true, blocked: true } })
    expect(await w.call(leaving())).toEqual({ status: 200, body: { received: true, recorded: 1 } })
    expect(w.contactState).toHaveBeenCalledWith("anna@example.test")
    expect(w.unsubscribeViaBrevo).toHaveBeenCalledWith("nlsub_1", NOW)
  })

  it("records a list-only leaving when our copy put the address on the list and Brevo has it off now", async () => {
    const w = world({ state: { exists: true, onList: false, blocked: false } })
    expect((await w.call(leaving())).body).toEqual({ received: true, recorded: 1 })
  })

  it("does NOT record on the call's word: Brevo says the address is still on the list and not blocked", async () => {
    const w = world({ state: { exists: true, onList: true, blocked: false } })
    expect((await w.call(leaving())).body).toEqual({ received: true, recorded: 0 })
    expect(w.unsubscribeViaBrevo).not.toHaveBeenCalled()
    expect(w.subs[0]!.status).toBe("confirmed")
  })

  it("does NOT take 'off the list' as a leaving when our copy did not put it there or has a newer state to send", async () => {
    for (const syncs of [
      [],
      [{ subscriber_id: "nlsub_1", dirty_at: null, synced_action: "remove" }],
      [{ subscriber_id: "nlsub_1", dirty_at: new Date(), synced_action: "upsert" }],
    ]) {
      const w = world({ syncs, state: { exists: true, onList: false, blocked: false } })
      expect([syncs, (await w.call(leaving())).body]).toEqual([syncs, { received: true, recorded: 0 }])
    }
    // nor a contact Brevo does not know at all
    const gone = world({ state: { exists: false, onList: false, blocked: false } })
    expect((await gone.call(leaving())).body).toEqual({ received: true, recorded: 0 })
  })

  it("an unknown, pending or already left address is a no-op with the same 200, without asking Brevo and without a log line", async () => {
    const w = world({
      subs: [
        { id: "nlsub_p", email: "pending@example.test", status: "pending" },
        { id: "nlsub_u", email: "left@example.test", status: "unsubscribed" },
      ],
    })
    for (const email of ["nobody@example.test", "pending@example.test", "left@example.test"])
      expect([email, await w.call(leaving(email))]).toEqual([email, { status: 200, body: { received: true, recorded: 0 } }])
    expect(w.contactState).not.toHaveBeenCalled()
    expect(w.unsubscribeViaBrevo).not.toHaveBeenCalled()
    expect(w.warn).not.toHaveBeenCalled()
    expect(w.subs.map((s) => s.status)).toEqual(["pending", "unsubscribed"])
  })

  it("a Brevo failure answers 503 (Brevo retries) and records nothing", async () => {
    const w = world({ state: new Error("BREVO_READ_FAILED_503") })
    expect((await w.call(leaving())).status).toBe(503)
    expect(w.unsubscribeViaBrevo).not.toHaveBeenCalled()
  })

  it("a surge stops it: at the hour's limit nothing more is recorded, nor asked from Brevo, the answer asks Brevo to retry (503), and one warning names only the count", async () => {
    const w = world({ leftLastHour: 15, confirmed: 283 })
    expect(await w.call([leaving(), leaving("b@example.test")])).toEqual({ status: 503, body: { message: "Stopped", recorded: 0 } })
    expect(w.contactState).not.toHaveBeenCalled()
    expect(w.unsubscribeViaBrevo).not.toHaveBeenCalled()
    expect(w.warn).toHaveBeenCalledTimes(1)
    expect(String(w.warn.mock.calls[0]![0])).not.toContain("@")
    // one below the limit it still records
    const below = world({ leftLastHour: 14, confirmed: 283 })
    expect((await below.call(leaving())).body).toEqual({ received: true, recorded: 1 })
  })

  it("never signs anyone up: a confirmation-like event is ignored", async () => {
    const w = world({ subs: [{ id: "nlsub_u", email: "left@example.test", status: "unsubscribed" }] })
    for (const event of ["listAddition", "contact_updated", "subscribed", "opened"])
      expect((await w.call(leaving("left@example.test", event))).body).toEqual({ received: true, recorded: 0 })
    expect(w.subs[0]!.status).toBe("unsubscribed")
    expect(w.newsletter.listNewsletterSubscribers).not.toHaveBeenCalled()
  })
})
