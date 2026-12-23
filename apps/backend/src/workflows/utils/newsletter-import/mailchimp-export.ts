import { MedusaError } from "@medusajs/framework/utils"

/**
 * THE MAILCHIMP NEWSLETTER LIST INTO THE SHOP'S OWN TABLE, ONCE (card 33d257e5, task commerce-brevo-s3). Pure functions: the CSV
 * reader, the row rule and the plan; `import-newsletter-mailchimp.ts` reads the files and writes the rows.
 *
 * THE FOUR FILES OF THE EXPORT (acrobot's measurement 2026-12-15, 74617; counted without reading an address here):
 *   subscribed.csv     283  confirmed in Mailchimp (CONFIRM_TIME set): CONFIRMED here. Balázs, 2026-12-15 11:06 UTC: their consent
 *                           is enough (K14). The consent row says where it came from (`source`, `consent_version`, `consent_text`).
 *   cleaned.csv          6  bounced addresses, and
 *   unsubscribed.csv     1  one who left: both UNSUBSCRIBED here (the "7 on the block list"), so the shop never puts them on a list
 *                           and a later double opt-in of their own is still possible. They are NOT sent to Brevo: there is no need
 *                           for Brevo to know them.
 *   nonsubscribed.csv  567  added through the API and never confirmed: NOT imported (Balázs: "a 567 nem kap").
 * An address in more than one file: the leaving wins. An address already in the table is not created again, and its row is left as
 * it is, with ONE exception: it is confirmed here and the export says it left AFTER that confirmation (somebody who left the old
 * list between the load and the opening). That leaving is applied, so a fresh export run again brings the shop up to date.
 */
export const MAILCHIMP_FILES = {
  "subscribed.csv": "confirmed",
  "cleaned.csv": "unsubscribed",
  "unsubscribed.csv": "unsubscribed",
  "nonsubscribed.csv": "skip",
} as const

export type MailchimpFile = keyof typeof MAILCHIMP_FILES

export const IMPORT_SOURCE = "mailchimp-import"
/** The first load's name, kept for every later run of the same list: the take-back recognises the load's rows by it. */
export const IMPORT_CONSENT_VERSION = "mailchimp-export-2026-12-15"

/** RFC 4180 CSV: quoted fields with commas, doubled quotes and line breaks; a UTF-8 BOM at the start is dropped. */
export const parseCsv = (text: string): string[][] => {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let quoted = false
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"'
        i++
      } else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ",") {
      row.push(field)
      field = ""
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++
      row.push(field)
      rows.push(row)
      row = []
      field = ""
    } else field += c
  }
  if (field !== "" || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""))
}

/** Mailchimp's export time, `YYYY-MM-DD HH:MM:SS` in UTC; anything else is no time. */
export const mailchimpTime = (value: string | undefined): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec((value ?? "").trim())
  if (!m) return null
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
  return Number.isNaN(date.getTime()) || date.getUTCMonth() !== +m[2] - 1 ? null : date
}

const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** `a***@example.test`: the only shape an address leaves this module in. */
export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf("@")
  return at < 1 ? "***" : `${email[0]}***${email.slice(at)}`
}

export type ImportRow = {
  email: string
  name: string
  status: "confirmed" | "unsubscribed"
  consented_at: Date
  confirmed_at: Date | null
  unsubscribed_at: Date | null
  consent_text: string
  file: MailchimpFile
}

export type RowProblem = { file: MailchimpFile; line: number; reason: string; email?: string }

const column = (header: string[], name: string) => header.indexOf(name)

/** One file's rows by the rule above; a row that cannot be taken is a problem (with a masked address), never a guess. */
export const readMailchimpFile = (
  file: MailchimpFile,
  text: string
): { rows: ImportRow[]; skipped: number; problems: RowProblem[] } => {
  const target = MAILCHIMP_FILES[file]
  const [header = [], ...records] = parseCsv(text)
  if (target === "skip") return { rows: [], skipped: records.length, problems: [] }
  const at = {
    email: column(header, "E-mail cím"),
    first: column(header, "Keresztnév"),
    last: column(header, "Vezetéknév"),
    optin: column(header, "OPTIN_TIME"),
    confirm: column(header, "CONFIRM_TIME"),
    unsub: column(header, "UNSUB_TIME"),
    clean: column(header, "CLEAN_TIME"),
    source: column(header, "SOURCE"),
  }
  if (at.email < 0 || at.confirm < 0) throw new MedusaError(MedusaError.Types.INVALID_DATA, `${file}: no "E-mail cím" or CONFIRM_TIME column`)
  const rows: ImportRow[] = []
  const problems: RowProblem[] = []
  records.forEach((record, i) => {
    const line = i + 2
    const email = (record[at.email] ?? "").trim().toLowerCase()
    if (!EMAIL_RX.test(email) || email.length > 320) {
      problems.push({ file, line, reason: "no valid address" })
      return
    }
    const name = [record[at.last], record[at.first]].map((x) => (x ?? "").trim()).filter(Boolean).join(" ")
    const optin = mailchimpTime(record[at.optin])
    const confirm = mailchimpTime(record[at.confirm])
    const source = (record[at.source] ?? "").trim() || "ismeretlen"
    if (target === "confirmed") {
      if (!confirm) {
        problems.push({ file, line, reason: "confirmed without CONFIRM_TIME", email: maskEmail(email) })
        return
      }
      rows.push({
        email,
        name,
        status: "confirmed",
        consented_at: confirm,
        confirmed_at: confirm,
        unsubscribed_at: null,
        consent_text: `Mailchimp-feliratkozás (${source}), megerősítve ${confirm.toISOString()}; átvéve a Mailchimp-exportból (K14).`,
        file,
      })
      return
    }
    const left = mailchimpTime(record[at.unsub]) ?? mailchimpTime(record[at.clean])
    const consented = optin ?? confirm ?? left
    if (!left || !consented) {
      problems.push({ file, line, reason: "a leaving without its time", email: maskEmail(email) })
      return
    }
    rows.push({
      email,
      name,
      status: "unsubscribed",
      consented_at: consented,
      confirmed_at: confirm,
      unsubscribed_at: left,
      consent_text: `Mailchimp-feliratkozás (${source}), ${file === "cleaned.csv" ? "visszapattanó cím" : "leiratkozott"} ${left.toISOString()}; átvéve a Mailchimp-exportból (K14), tiltólistára.`,
      file,
    })
  })
  return { rows, skipped: 0, problems }
}

/** What the shop already holds for an address of the export. */
export type ExistingRow = { id: string; status: string; confirmed_at: Date | string | null }

export type ImportPlan = {
  create: ImportRow[]
  /** confirmed rows of the shop that the export says left after their confirmation */
  leave: { id: string; left_at: Date }[]
  counts: {
    left_since: number
    confirmed: number
    unsubscribed: number
    already_in_shop: Record<string, number>
    leaving_won_over_confirmed: number
    duplicate_in_export: number
    not_imported_nonsubscribed: number
    problems: number
  }
  problems: RowProblem[]
}

/** Is this leaving newer than what the shop holds? Only a confirmed row can be left, and only by a later leaving. */
export const leftSince = (leftAt: Date | null, existing: Pick<ExistingRow, "status" | "confirmed_at">): boolean =>
  leftAt !== null &&
  existing.status === "confirmed" &&
  existing.confirmed_at !== null &&
  new Date(existing.confirmed_at).getTime() < leftAt.getTime()

/**
 * THE PLAN: one row per address. The leaving wins over a confirmation in another file; an address already in the shop is not
 * created (its status is counted); a duplicate within the same status is counted once.
 */
export const planNewsletterImport = (
  files: Partial<Record<MailchimpFile, string>>,
  existingByEmail: Map<string, ExistingRow>
): ImportPlan => {
  const byEmail = new Map<string, ImportRow>()
  const problems: RowProblem[] = []
  let skipped = 0
  let leavingWon = 0
  let duplicates = 0
  for (const file of Object.keys(MAILCHIMP_FILES) as MailchimpFile[]) {
    const text = files[file]
    if (text === undefined) continue
    const read = readMailchimpFile(file, text)
    skipped += read.skipped
    problems.push(...read.problems)
    for (const row of read.rows) {
      const seen = byEmail.get(row.email)
      if (!seen) byEmail.set(row.email, row)
      else if (seen.status === row.status) duplicates++
      else {
        leavingWon++
        if (row.status === "unsubscribed") byEmail.set(row.email, row)
      }
    }
  }
  const already: Record<string, number> = {}
  const create: ImportRow[] = []
  const leave: ImportPlan["leave"] = []
  for (const row of byEmail.values()) {
    const existing = existingByEmail.get(row.email)
    if (!existing) {
      create.push(row)
      continue
    }
    const key = `${row.status}->${existing.status}`
    already[key] = (already[key] ?? 0) + 1
    if (leftSince(row.unsubscribed_at, existing)) leave.push({ id: existing.id, left_at: row.unsubscribed_at! })
  }
  return {
    create,
    leave,
    counts: {
      left_since: leave.length,
      confirmed: create.filter((r) => r.status === "confirmed").length,
      unsubscribed: create.filter((r) => r.status === "unsubscribed").length,
      already_in_shop: already,
      leaving_won_over_confirmed: leavingWon,
      duplicate_in_export: duplicates,
      not_imported_nonsubscribed: skipped,
      problems: problems.length,
    },
    problems,
  }
}

export type ImportInput =
  | { mode: "plan"; dir: string }
  | { mode: "apply"; dir: string; confirm_confirmed: number; confirm_unsubscribed: number; confirm_left: number; sync_on_ack: boolean }

/** The script's one argument: base64 of `{"mode":"plan"|"apply","dir":...,...}`; errors name the field, never echo the input. */
export const decodeImportInput = (raw: string | null): ImportInput => {
  if (!raw) throw new MedusaError(MedusaError.Types.INVALID_DATA, "no input: the base64 of a JSON object as the one word after the script path")
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input is not base64 of valid JSON")
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input must be a JSON object")
  const obj = json as Record<string, unknown>
  const mode = obj.mode ?? "plan"
  if (mode !== "plan" && mode !== "apply") throw new MedusaError(MedusaError.Types.INVALID_DATA, "mode must be plan or apply")
  if (typeof obj.dir !== "string" || !obj.dir.trim()) throw new MedusaError(MedusaError.Types.INVALID_DATA, "dir must be the export folder's path")
  const dir = obj.dir.trim()
  if (mode === "plan") return { mode, dir }
  if (!Number.isInteger(obj.confirm_confirmed) || !Number.isInteger(obj.confirm_unsubscribed))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "apply needs confirm_confirmed and confirm_unsubscribed: the plan's two counts")
  const left = obj.confirm_left ?? 0
  if (!Number.isInteger(left)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "confirm_left must be the plan's left_since count")
  return {
    mode,
    dir,
    confirm_confirmed: obj.confirm_confirmed as number,
    confirm_unsubscribed: obj.confirm_unsubscribed as number,
    confirm_left: left as number,
    sync_on_ack: obj.sync_on_ack === true,
  }
}

/**
 * Why `apply` must not write this plan, or null: the counts must repeat the plan's, both files of the leavings must be there (without
 * them a later run would report nobody left), and a running Brevo sync must be acknowledged.
 */
export const applyRefusal = (
  input: Extract<ImportInput, { mode: "apply" }>,
  plan: ImportPlan,
  syncOn: boolean,
  missingFiles: string[] = []
): string | null => {
  const missing = missingFiles.filter((f) => f === "unsubscribed.csv" || f === "cleaned.csv")
  if (missing.length) return `the export lacks ${missing.join(" and ")}: without the leavings nothing is written`
  if (input.confirm_confirmed !== plan.counts.confirmed || input.confirm_unsubscribed !== plan.counts.unsubscribed)
    return `the confirmation does not repeat the plan (confirmed ${plan.counts.confirmed}, unsubscribed ${plan.counts.unsubscribed})`
  if (input.confirm_left !== plan.counts.left_since)
    return `the confirmation does not repeat the plan's leavings (confirm_left ${plan.counts.left_since})`
  if (plan.counts.problems > 0) return "the plan has problems: nothing is written until the export is clean"
  if (syncOn && !input.sync_on_ack)
    return "ACROPORA_BREVO_SYNC is on: the confirmed rows go to Brevo within a minute; repeat with sync_on_ack true if that is meant"
  return null
}

export type ImportService = {
  listNewsletterSubscribers(filters: { email: string[] }, config: { take: number }): Promise<unknown[]>
  createNewsletterSubscribers(rows: Record<string, unknown>[]): Promise<unknown[]>
  markForBrevoSync(subscriberId: string): Promise<unknown>
  unsubscribeViaImport(subscriberId: string, leftAt: Date): Promise<boolean>
}

const BATCH = 100

/**
 * WRITES THE PLAN'S ROWS. Each batch looks the addresses up once more right before it writes (a sign-up between the plan and the
 * apply is left as it is, and counted), and the unique index on the address is the last guard. Only a CONFIRMED row is marked for
 * the Brevo copy (S1); an unsubscribed one stays in the shop. A failure stops the run; running it again is safe, because the rows
 * already written are then "already in the shop".
 */
export const applyNewsletterImport = async (
  service: ImportService,
  rows: ImportRow[],
  newToken: () => string,
  leave: ImportPlan["leave"] = []
): Promise<{ created: number; marked: number; appeared_meanwhile: number; left: number }> => {
  let created = 0
  let marked = 0
  let appeared = 0
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH)
    const found = (await service.listNewsletterSubscribers({ email: batch.map((r) => r.email) }, { take: BATCH })) as {
      email: string
    }[]
    const taken = new Set(found.map((r) => r.email))
    const fresh = batch.filter((r) => !taken.has(r.email))
    appeared += batch.length - fresh.length
    if (!fresh.length) continue
    const made = (await service.createNewsletterSubscribers(
      fresh.map((r) => ({
        email: r.email,
        name: r.name,
        consent_text: r.consent_text,
        consent_version: IMPORT_CONSENT_VERSION,
        consent_language: "hu",
        consented_at: r.consented_at,
        source: IMPORT_SOURCE,
        status: r.status,
        confirmed_at: r.confirmed_at,
        unsubscribed_at: r.unsubscribed_at,
        unsubscribed_via: r.status === "unsubscribed" ? "import" : null,
        unsubscribe_token: newToken(),
      }))
    )) as { id: string; status: string }[]
    created += made.length
    for (const row of made) {
      if (row.status !== "confirmed") continue
      await service.markForBrevoSync(row.id)
      marked++
    }
  }
  let left = 0
  for (const row of leave) if (await service.unsubscribeViaImport(row.id, row.left_at)) left++
  return { created, marked, appeared_meanwhile: appeared, left }
}
