import {
  IMPORT_CONSENT_VERSION,
  IMPORT_SOURCE,
  applyNewsletterImport,
  applyRefusal,
  decodeImportInput,
  mailchimpTime,
  parseCsv,
  planNewsletterImport,
} from "../mailchimp-export"

/*
  WHAT TURNS THIS RED (card 33d257e5, task commerce-brevo-s3): a never-confirmed address imported, a cleaned or left address put on
  the list, a confirmation winning over a leaving in another file, an existing shop row overwritten, an unsubscribed row sent to
  Brevo, an apply whose counts do not repeat the plan, an apply with problems, or with the Brevo sync on and not acknowledged, a
  full address in a problem, or somebody who left the old list after the load still confirmed after a fresh export. The header is the measured one (acrobot 74617); the addresses are made up.
*/
const HEADER =
  '"E-mail cím",Keresztnév,Vezetéknév,Cím,Telefonszám,Születésnap,MEMBER_RATING,OPTIN_TIME,OPTIN_IP,CONFIRM_TIME,CONFIRM_IP,DATE_ADDED,GMTOFF,DSTOFF,TIMEZONE,CC,REGION,LEID,EUID,NOTES,TAGS,SOURCE'
const row = (email: string, o: { first?: string; last?: string; optin?: string; confirm?: string; source?: string; extra?: string[] } = {}) =>
  [email, o.first ?? "Anna", o.last ?? "Kiss", "", "", "", "2", o.optin ?? "", "", o.confirm ?? "", "", "", "", "", "", "", "", "", "", "", "", o.source ?? "Popup Form", ...(o.extra ?? [])]
    .map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v))
    .join(",")
const file = (extraHeader: string[], rows: string[]) => "﻿" + [HEADER + (extraHeader.length ? "," + extraHeader.join(",") : ""), ...rows].join("\r\n") + "\r\n"

const T = "2024-03-04 12:34:56"
const FILES = {
  "subscribed.csv": file(["LAST_CHANGED", "UNSUB_TIME"], [
    row("Anna@Example.test", { optin: T, confirm: T, extra: [T, ""] }),
    row("bela@example.test", { first: "Béla", last: "Nagy, ifj.", confirm: "2023-01-02 03:04:05", source: "API", extra: [T, ""] }),
    row("both@example.test", { confirm: T, extra: [T, ""] }),
  ]),
  "cleaned.csv": file(["CLEAN_TIME", "CLEAN_CAMPAIGN_TITLE", "CLEAN_CAMPAIGN_ID"], [
    row("bounce@example.test", { confirm: T, extra: ["2025-01-01 00:00:00", "x", "y"] }),
  ]),
  "unsubscribed.csv": file(["UNSUB_TIME", "UNSUB_CAMPAIGN_TITLE", "UNSUB_CAMPAIGN_ID", "UNSUB_REASON", "UNSUB_REASON_OTHER"], [
    row("both@example.test", { optin: T, confirm: T, extra: ["2025-02-02 00:00:00", "", "", "NOSIGNUP", ""] }),
  ]),
  "nonsubscribed.csv": file(["LAST_CHANGED", "UNSUB_TIME"], [row("never@example.test", { confirm: T, source: "API", extra: ["", ""] })]),
}

describe("parseCsv", () => {
  it("drops the BOM and reads quoted commas, doubled quotes and line breaks", () => {
    expect(parseCsv('﻿"E-mail cím",b\r\n"x,y","he said ""hi"""\n"two\nlines",z\n')).toEqual([
      ["E-mail cím", "b"],
      ["x,y", 'he said "hi"'],
      ["two\nlines", "z"],
    ])
  })
})

describe("mailchimpTime", () => {
  it("reads Mailchimp's UTC time and nothing else", () => {
    expect(mailchimpTime("2024-03-04 12:34:56")?.toISOString()).toBe("2024-03-04T12:34:56.000Z")
    expect([mailchimpTime(""), mailchimpTime("2024-02-30 00:00:00"), mailchimpTime("04/03/2024")]).toEqual([null, null, null])
  })
})

describe("planNewsletterImport", () => {
  it("confirmed from subscribed, the cleaned and the left unsubscribed, the never-confirmed not at all; the leaving wins", () => {
    const plan = planNewsletterImport(FILES, new Map())
    const by = Object.fromEntries(plan.create.map((r) => [r.email, r]))
    expect(Object.keys(by).sort()).toEqual(["anna@example.test", "bela@example.test", "both@example.test", "bounce@example.test"])
    expect([by["anna@example.test"]!.status, by["bela@example.test"]!.status, by["both@example.test"]!.status, by["bounce@example.test"]!.status]).toEqual([
      "confirmed",
      "confirmed",
      "unsubscribed",
      "unsubscribed",
    ])
    expect(plan.counts).toEqual({
      left_since: 0,
      confirmed: 2,
      unsubscribed: 2,
      already_in_shop: {},
      leaving_won_over_confirmed: 1,
      duplicate_in_export: 0,
      not_imported_nonsubscribed: 1,
      problems: 0,
    })
    // the name in Hungarian order, the consent from the confirmation, the leaving's own time
    expect(by["bela@example.test"]).toMatchObject({ name: "Nagy, ifj. Béla", consented_at: new Date("2023-01-02T03:04:05Z") })
    expect(by["bela@example.test"]!.consent_text).toContain("API")
    expect(by["both@example.test"]!.unsubscribed_at).toEqual(new Date("2025-02-02T00:00:00Z"))
    expect(by["bounce@example.test"]!.unsubscribed_at).toEqual(new Date("2025-01-01T00:00:00Z"))
  })

  it("an address already in the shop is not created, only counted with both statuses", () => {
    const shop = (status: string) => ({ id: status, status, confirmed_at: null })
    const plan = planNewsletterImport(FILES, new Map([["anna@example.test", shop("unsubscribed")], ["bounce@example.test", shop("pending")]]))
    expect(plan.create.map((r) => r.email).sort()).toEqual(["bela@example.test", "both@example.test"])
    expect(plan.counts.already_in_shop).toEqual({ "confirmed->unsubscribed": 1, "unsubscribed->pending": 1 })
    expect(plan.leave).toEqual([])
  })

  it("a confirmed row whose leaving is later than its confirmation is to be left; an earlier one, or another state, is not", () => {
    const confirmed = (id: string, at: string | null) => ({ id, status: "confirmed", confirmed_at: at })
    const plan = planNewsletterImport(
      FILES,
      new Map([
        // left 2025-02-02, confirmed before it
        ["both@example.test", confirmed("nlsub_left", "2024-03-04T12:34:56Z")],
        // bounced 2025-01-01, but confirmed in the shop since
        ["bounce@example.test", confirmed("nlsub_again", "2026-01-01T00:00:00Z")],
        // still on the list in the export
        ["anna@example.test", confirmed("nlsub_stays", "2024-03-04T12:34:56Z")],
      ])
    )
    expect(plan.leave).toEqual([{ id: "nlsub_left", left_at: new Date("2025-02-02T00:00:00Z") }])
    expect(plan.counts.left_since).toBe(1)
    const pending = planNewsletterImport(FILES, new Map([["both@example.test", { id: "p", status: "pending", confirmed_at: null }]]))
    expect(pending.leave).toEqual([])
  })

  it("a row it cannot take is a problem with a masked address, never a guess", () => {
    const bad = { "subscribed.csv": file([], [row("nem-cim"), row("nodate@example.test", { confirm: "" })]) }
    const plan = planNewsletterImport(bad, new Map())
    expect(plan.create).toEqual([])
    expect(plan.problems).toEqual([
      { file: "subscribed.csv", line: 2, reason: "no valid address" },
      { file: "subscribed.csv", line: 3, reason: "confirmed without CONFIRM_TIME", email: "n***@example.test" },
    ])
    expect(JSON.stringify(plan.problems)).not.toContain("nodate@")
  })

  it("a file without the address or CONFIRM_TIME column is refused, not read as empty", () => {
    expect(() => planNewsletterImport({ "subscribed.csv": "Email,X\na@b.hu,1\n" }, new Map())).toThrow("no \"E-mail cím\" or CONFIRM_TIME")
  })
})

describe("decodeImportInput and applyRefusal", () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64")
  const plan = planNewsletterImport(FILES, new Map())

  it("plan by default; apply needs both counts", () => {
    expect(decodeImportInput(b64({ dir: "/x" }))).toEqual({ mode: "plan", dir: "/x" })
    expect(() => decodeImportInput(b64({ mode: "apply", dir: "/x", confirm_confirmed: 2 }))).toThrow("confirm_unsubscribed")
    expect(() => decodeImportInput(null)).toThrow("no input")
  })

  it("apply only when the counts repeat the plan, the plan is clean, and a running sync is acknowledged", () => {
    const ok = decodeImportInput(b64({ mode: "apply", dir: "/x", confirm_confirmed: 2, confirm_unsubscribed: 2 }))
    if (ok.mode !== "apply") throw new Error("mode")
    expect(applyRefusal(ok, plan, false)).toBeNull()
    expect(applyRefusal({ ...ok, confirm_confirmed: 3 }, plan, false)).toContain("does not repeat the plan")
    expect(applyRefusal(ok, plan, true)).toContain("sync_on_ack")
    expect(applyRefusal({ ...ok, sync_on_ack: true }, plan, true)).toBeNull()
    const leaving = { ...plan, counts: { ...plan.counts, left_since: 2 } }
    expect(applyRefusal(ok, leaving, false)).toContain("confirm_left 2")
    expect(applyRefusal({ ...ok, confirm_left: 2 }, leaving, false)).toBeNull()
    expect(applyRefusal(ok, plan, false, ["cleaned.csv", "unsubscribed.csv"])).toContain("cleaned.csv and unsubscribed.csv")
    expect(applyRefusal(ok, plan, false, ["nonsubscribed.csv"])).toBeNull()
    const dirty = { ...plan, counts: { ...plan.counts, problems: 1 } }
    expect(applyRefusal(ok, dirty, false)).toContain("problems")
  })
})

describe("applyNewsletterImport", () => {
  it("writes the rows with their source, marks only the confirmed for Brevo, and leaves an address that appeared meanwhile", async () => {
    const rows: Record<string, unknown>[] = []
    const marked: string[] = []
    const service = {
      listNewsletterSubscribers: jest.fn(async (f: { email: string[] }) => (f.email.includes("bela@example.test") ? [{ email: "bela@example.test" }] : [])),
      createNewsletterSubscribers: jest.fn(async (input: Record<string, unknown>[]) =>
        input.map((r, i) => {
          rows.push(r)
          return { id: `nlsub_${rows.length}_${i}`, status: r.status }
        })
      ),
      markForBrevoSync: jest.fn(async (id: string) => marked.push(id)),
      unsubscribeViaImport: jest.fn(async (id: string) => id === "nlsub_left"),
    }
    const plan = planNewsletterImport(FILES, new Map())
    const at = new Date("2026-12-23T00:00:00Z")
    const done = await applyNewsletterImport(service, plan.create, () => "tok", [
      { id: "nlsub_left", left_at: at },
      { id: "nlsub_changed", left_at: at },
    ])
    expect(done).toEqual({ created: 3, marked: 1, appeared_meanwhile: 1, left: 1 })
    expect(service.unsubscribeViaImport.mock.calls.map((c) => c[0])).toEqual(["nlsub_left", "nlsub_changed"])
    expect(rows.map((r) => [r.email, r.status, r.source, r.consent_version, r.unsubscribed_via, r.unsubscribe_token]).sort()).toEqual([
      ["anna@example.test", "confirmed", IMPORT_SOURCE, IMPORT_CONSENT_VERSION, null, "tok"],
      ["both@example.test", "unsubscribed", IMPORT_SOURCE, IMPORT_CONSENT_VERSION, "import", "tok"],
      ["bounce@example.test", "unsubscribed", IMPORT_SOURCE, IMPORT_CONSENT_VERSION, "import", "tok"],
    ])
    expect(marked).toHaveLength(1)
  })
})
