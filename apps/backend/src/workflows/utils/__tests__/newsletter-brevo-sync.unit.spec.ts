import { NEWSLETTER_MODULE } from "../../../modules/newsletter"
import { BrevoSyncError } from "../../../modules/newsletter/brevo-client"
import { BREVO_SYNC_MAX_ATTEMPTS } from "../../../modules/newsletter/brevo-sync"
import { runNewsletterBrevoSync } from "../newsletter-brevo-sync"

/*
  ONE RUN OF THE BREVO COPY (card 33d257e5, S1). WHAT TURNS THIS RED: a run without the switch; an action sent that is not the subscriber's
  CURRENT state (barracuda 73993, 1: an upsert that failed must not be retried as an upsert after a leaving); a failure that keeps more
  than its code; a row whose subscriber is gone retried forever.
*/

const ON = { ACROPORA_BREVO_SYNC: "on", BREVO_API_KEY: "k", BREVO_NEWSLETTER_LIST_ID: "7" } as NodeJS.ProcessEnv

type Sub = { id: string; email: string; status: string; confirmed_at: string | null; unsubscribed_at: string | null }

const world = (subscribers: Sub[]) => {
  const claims = [{ id: "nlbrevo_1", subscriber_id: "nlsub_1", dirty_at: "2026-12-15 12:00:00+00", attempts: 0 }]
  const service = {
    claimBrevoSyncs: jest.fn(async (_limit: number) => claims.map((c) => ({ ...c }))),
    listNewsletterSubscribers: jest.fn(async (filters: { id: string }) => subscribers.filter((s) => s.id === filters.id)),
    finishBrevoSyncSent: jest.fn(async (..._args: unknown[]) => true),
    finishBrevoSyncFailed: jest.fn(async (claim: { attempts: number }, _kind: string) =>
      claim.attempts + 1 >= BREVO_SYNC_MAX_ATTEMPTS ? ("dead" as const) : ("retry" as const)
    ),
  }
  const container = {
    resolve: (key: string) => {
      if (key === NEWSLETTER_MODULE) return service
      throw new Error(`unexpected ${key}`)
    },
  } as never
  const client = { upsertContact: jest.fn(async (..._args: unknown[]) => {}), removeFromList: jest.fn(async (..._args: unknown[]) => {}) }
  return { service, container, client, clientFor: jest.fn(() => client) }
}

const confirmed: Sub = { id: "nlsub_1", email: "vevo@example.test", status: "confirmed", confirmed_at: "2026-12-15T10:00:00Z", unsubscribed_at: null }

describe("runNewsletterBrevoSync", () => {
  it("does nothing, claims nothing, without the switch, the key or the list", async () => {
    const w = world([confirmed])
    expect(await runNewsletterBrevoSync(w.container, { ...ON, ACROPORA_BREVO_SYNC: "" }, w.clientFor)).toBeNull()
    expect(await runNewsletterBrevoSync(w.container, { ...ON, BREVO_API_KEY: "" }, w.clientFor)).toBeNull()
    expect(w.service.claimBrevoSyncs).not.toHaveBeenCalled()
    expect(w.clientFor).not.toHaveBeenCalled()
  })

  it("sends the CURRENT state: a failed upsert, then a leaving, and the next run takes the address off the list", async () => {
    const sub = { ...confirmed }
    const w = world([sub])
    w.client.upsertContact.mockRejectedValueOnce(new BrevoSyncError("BREVO_UPSERT_FAILED_503"))
    expect(await runNewsletterBrevoSync(w.container, ON, w.clientFor)).toEqual({ tried: 1, sent: 0, retry: 1, dead: 0 })
    expect(w.service.finishBrevoSyncFailed).toHaveBeenCalledWith(expect.objectContaining({ id: "nlbrevo_1" }), "BREVO_UPSERT_FAILED_503")

    // the subscriber leaves while the upsert waits for its retry
    Object.assign(sub, { status: "unsubscribed", unsubscribed_at: "2026-12-15T12:05:00Z" })
    expect(await runNewsletterBrevoSync(w.container, ON, w.clientFor)).toEqual({ tried: 1, sent: 1, retry: 0, dead: 0 })
    expect(w.client.upsertContact).toHaveBeenCalledTimes(1)
    expect(w.client.removeFromList).toHaveBeenCalledWith("vevo@example.test")
    expect(w.service.finishBrevoSyncSent).toHaveBeenCalledWith(expect.objectContaining({ id: "nlbrevo_1" }), "remove")
  })

  it("a confirmed subscriber goes on the list, a fresh confirmation after a leaving lifts the block", async () => {
    const w = world([{ ...confirmed, confirmed_at: "2026-12-15T11:00:00Z", unsubscribed_at: "2026-12-10T10:00:00Z" }])
    await runNewsletterBrevoSync(w.container, ON, w.clientFor)
    expect(w.client.upsertContact).toHaveBeenCalledWith("vevo@example.test", true)
    expect(w.service.finishBrevoSyncSent).toHaveBeenCalledWith(expect.anything(), "upsert")
  })

  it("an unexpected error keeps only a code; a subscriber that is gone is dead at once", async () => {
    const w = world([confirmed])
    w.client.upsertContact.mockRejectedValueOnce(new Error("vevo@example.test exploded"))
    await runNewsletterBrevoSync(w.container, ON, w.clientFor)
    expect(w.service.finishBrevoSyncFailed).toHaveBeenLastCalledWith(expect.anything(), "BREVO_SYNC_UNEXPECTED")

    const gone = world([])
    expect(await runNewsletterBrevoSync(gone.container, ON, gone.clientFor)).toEqual({ tried: 1, sent: 0, retry: 0, dead: 1 })
    expect(gone.service.finishBrevoSyncFailed).toHaveBeenCalledWith(
      expect.objectContaining({ attempts: BREVO_SYNC_MAX_ATTEMPTS - 1 }),
      "SUBSCRIBER_GONE"
    )
    expect(gone.client.upsertContact).not.toHaveBeenCalled()
    expect(gone.client.removeFromList).not.toHaveBeenCalled()
  })
})
