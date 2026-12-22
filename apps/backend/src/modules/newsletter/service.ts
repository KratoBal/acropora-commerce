import { Context } from "@medusajs/framework/types"
import {
  generateEntityId,
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"

import {
  type ClaimedSync,
  type SyncKnex,
  claimDueSyncs,
  finishSyncFailed,
  finishSyncSent,
  markSubscriberForSync,
} from "./brevo-sync"

import {
  type NewsletterMailResult,
  type NewsletterStatus,
  NEWSLETTER_CONFIRM_TTL_MS,
  NEWSLETTER_MAIL_NOT_SENT,
  confirmationCoolingDown,
  confirmationLinkLive,
  newNewsletterToken,
  newsletterTokenHash,
} from "./double-opt-in"
import NewsletterBrevoSync from "./models/newsletter-brevo-sync"
import NewsletterSubscriber from "./models/newsletter-subscriber"
import { leftSince } from "../../workflows/utils/newsletter-import/mailchimp-export"

export type NewsletterSignUp = {
  /** Already trimmed and lowercased by the route's validator. */
  email: string
  name: string
  consent_text: string
  consent_version: string
  /** The form's language: `hu` or `en`. */
  consent_language: string
  consented_at: Date
  source: string
}

/**
 * What a sign-up leads to. `confirm`: the confirmation mail goes out with these
 * tokens (they exist only here and in the mail). `none`: the address is already
 * confirmed, or pending with a confirmation mailed inside the cooldown; nothing
 * changes and nothing is sent. The route answers the same either way, so the
 * answer does not tell whether an address is on the list.
 */
export type NewsletterSignUpResult =
  | {
      action: "confirm"
      id: string
      name: string
      language: string
      confirmation_token: string
      unsubscribe_token: string
    }
  | { action: "none" }

export type NewsletterTokenResult =
  | { result: "confirmed" | "unsubscribed" }
  | { result: "invalid" | "expired" }

type SubscriberRow = {
  id: string
  status: NewsletterStatus
  confirmation_sent_at: Date | string | null
  confirmation_mail_result?: string | null
  unsubscribe_token: string | null
}

/** The most unsent confirmations listed one by one (the OS list's page is small; `total` stays true above it). */
export const UNSENT_LIST_TAKE = 200

/** The module's transaction context as the sync's statements need it. */
const syncKnex = (sharedContext: Context): SyncKnex => {
  const knex = (
    sharedContext.transactionManager as { getTransactionContext(): SyncKnex | undefined } | undefined
  )?.getTransactionContext()
  if (!knex) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "The Brevo sync runs only inside a transaction.")
  return knex
}

class NewsletterModuleService extends MedusaService({ NewsletterSubscriber, NewsletterBrevoSync }) {
  /**
   * THE SIGN-UP, by address (double opt-in, card d707cf5f). A new address, or one
   * that is pending or left: the row takes the name and the consent given now,
   * turns (or stays) `pending`, and gets a NEW confirmation token, so only the
   * latest mail's link works. A confirmed address is left as it is: a sign-up
   * nobody confirmed must not rewrite a confirmed row's name or consent. A pending
   * address mailed less than thirty minutes ago is left as it is too
   * (`NEWSLETTER_CONFIRM_COOLDOWN_MS`): its link still works, and no stranger can
   * turn sign-ups into a stream of mails to it.
   *
   * The unique index on `email` is the real guard; two sign-ups racing on the same
   * new address end in one row and one constraint error, which the route answers
   * like any other failure.
   */
  async signUpByEmail(input: NewsletterSignUp, now: Date = new Date()): Promise<NewsletterSignUpResult> {
    const [existing] = (await this.listNewsletterSubscribers(
      { email: input.email },
      { take: 1 }
    )) as unknown as SubscriberRow[]
    if (existing?.status === "confirmed") return { action: "none" }
    if (existing?.status === "pending" && confirmationCoolingDown(existing.confirmation_sent_at, now, existing.confirmation_mail_result))
      return { action: "none" }

    const confirmationToken = newNewsletterToken()
    const unsubscribeToken = existing?.unsubscribe_token ?? newNewsletterToken()
    const changes = {
      ...input,
      status: "pending" as const,
      confirmation_token_hash: newsletterTokenHash(confirmationToken),
      confirmation_sent_at: now,
      // a new token, a new mail: what became of the last one says nothing about this one until it is recorded
      confirmation_mail_result: null,
      confirmation_mail_result_at: null,
      unsubscribe_token: unsubscribeToken,
    }
    const [row] = existing
      ? await this.updateNewsletterSubscribers([{ id: existing.id, ...changes }])
      : await this.createNewsletterSubscribers([changes])
    return {
      action: "confirm",
      id: row!.id,
      name: input.name,
      language: input.consent_language,
      confirmation_token: confirmationToken,
      unsubscribe_token: unsubscribeToken,
    }
  }

  /**
   * WHAT BECAME OF THE MAIL for the sign-up sent at `sentAt`. Written only if the row still carries THAT sign-up's token (a later
   * sign-up replaced it, and its own result is the one that counts); a result for an older send is dropped.
   */
  async recordConfirmationMailResult(
    id: string,
    sentAt: Date,
    result: NewsletterMailResult,
    at: Date = new Date()
  ): Promise<boolean> {
    const [row] = (await this.listNewsletterSubscribers({ id }, { take: 1 })) as unknown as SubscriberRow[]
    if (!row || !row.confirmation_sent_at || new Date(row.confirmation_sent_at).getTime() !== sentAt.getTime()) return false
    await this.updateNewsletterSubscribers([{ id, confirmation_mail_result: result, confirmation_mail_result_at: at }])
    return true
  }

  /**
   * THE PENDING SIGN-UPS WHOSE LAST CONFIRMATION MAIL WAS NOT SENT and whose link would still be live: the OS list's source.
   * `switch_off` is ONE summary (the switch is off by design until the text is approved, so a row each would bury the mails that
   * are really stuck: barracuda 60924): how many, and when the latest was. The other reasons are a row each, newest first, at most
   * `UNSENT_LIST_TAKE`; `total` counts them all (the summary as one), so the number stays true above the cap.
   */
  async listUnsentConfirmations(now: Date = new Date()): Promise<{
    rows: { id: string; email: string; result: NewsletterMailResult; at: Date }[]
    switchOff: { count: number; latest: Date | null }
    total: number
  }> {
    const live = { $gte: new Date(now.getTime() - NEWSLETTER_CONFIRM_TTL_MS) }
    type Row = SubscriberRow & { email: string; confirmation_mail_result_at?: Date | string | null }
    const [switchRows, switchCount] = (await this.listAndCountNewsletterSubscribers(
      { status: "pending", confirmation_mail_result: "switch_off", confirmation_sent_at: live },
      { take: 1, order: { confirmation_sent_at: "DESC" } }
    )) as unknown as [Row[], number]
    const [others, otherCount] = (await this.listAndCountNewsletterSubscribers(
      {
        status: "pending",
        confirmation_mail_result: NEWSLETTER_MAIL_NOT_SENT.filter((result) => result !== "switch_off"),
        confirmation_sent_at: live,
      },
      { take: UNSENT_LIST_TAKE, order: { confirmation_sent_at: "DESC" } }
    )) as unknown as [Row[], number]
    const at = (row: Row) => new Date(row.confirmation_mail_result_at ?? row.confirmation_sent_at!)
    return {
      rows: others.map((row) => ({ id: row.id, email: row.email, result: row.confirmation_mail_result as NewsletterMailResult, at: at(row) })),
      switchOff: { count: switchCount, latest: switchRows[0] ? at(switchRows[0]) : null },
      total: otherCount + (switchCount > 0 ? 1 : 0),
    }
  }

  /**
   * THE CONFIRMATION LINK. It works once, within its time, and only for a pending
   * row: using it clears the token, and so does leaving, so an old link cannot put
   * back an address that left. An unknown token and a used one are the same
   * `invalid` (nothing tells which addresses exist).
   */
  async confirmByToken(token: string, now: Date = new Date()): Promise<NewsletterTokenResult> {
    const { email: _email, ...answer } = await this.confirmByTokenWithEmail(token, now)
    return answer
  }

  /**
   * THE SAME CONFIRMATION, and the address it confirmed when it did (loyalty bonus, card dfb79916: the route credits the points of the
   * customer with this address). The address is for the SERVER's use only: the route answers the visitor with `{ result }` and nothing
   * else, so nothing tells which addresses exist.
   */
  async confirmByTokenWithEmail(
    token: string,
    now: Date = new Date()
  ): Promise<NewsletterTokenResult & { email?: string }> {
    const [row] = (await this.listNewsletterSubscribers(
      { confirmation_token_hash: newsletterTokenHash(token) },
      { take: 1 }
    )) as unknown as (SubscriberRow & { email?: string })[]
    if (!row || row.status !== "pending") return { result: "invalid" }
    if (!confirmationLinkLive(row.confirmation_sent_at, now)) return { result: "expired" }
    // the Brevo copy follows the change (S1), marked BEFORE and AFTER the write (`markSubscriberForSync`)
    await this.markForBrevoSync(row.id)
    await this.updateNewsletterSubscribers([
      { id: row.id, status: "confirmed", confirmed_at: now, confirmation_token_hash: null },
    ])
    await this.markForBrevoSync(row.id)
    return { result: "confirmed", email: row.email }
  }

  /**
   * THE LEAVING LINK: as easy as the sign-up, no sign-in, no expiry. Leaving twice
   * answers the same; the first time is the one recorded.
   */
  async unsubscribeByToken(token: string, now: Date = new Date()): Promise<NewsletterTokenResult> {
    const { changed: _changed, row: _row, ...answer } = await this.unsubscribeByTokenWithRow(token, now)
    return answer
  }

  /**
   * THE SAME LEAVING, and whether THIS call made it, with the row it left (the leaving's confirmation mail, card cdb171a9: it goes once, on
   * the call that changed the status, to that row's address). For the SERVER's use only: the route answers the visitor with `{ result }`.
   */
  async unsubscribeByTokenWithRow(
    token: string,
    now: Date = new Date()
  ): Promise<
    NewsletterTokenResult & {
      changed: boolean
      row?: { id: string; email: string; name: string; consent_language: string }
    }
  > {
    const [row] = (await this.listNewsletterSubscribers(
      { unsubscribe_token: token },
      { take: 1 }
    )) as unknown as (SubscriberRow & { email: string; name: string; consent_language: string })[]
    if (!row) return { result: "invalid", changed: false }
    const changed = row.status !== "unsubscribed"
    if (changed) {
      // a leaving must reach Brevo too (S1): marked BEFORE and AFTER the write (`markSubscriberForSync`)
      await this.markForBrevoSync(row.id)
      await this.updateNewsletterSubscribers([
        { id: row.id, status: "unsubscribed", unsubscribed_at: now, confirmation_token_hash: null, unsubscribed_via: "link" },
      ])
      await this.markForBrevoSync(row.id)
    }
    return {
      result: "unsubscribed",
      changed,
      row: { id: row.id, email: row.email, name: row.name, consent_language: row.consent_language },
    }
  }

  /**
   * THE ACCOUNT WAS DELETED (the customer's own "Fiók törlése"): the address leaves the list as if by its link, whatever state it
   * was in (a pending sign-up stops too), and Brevo is told. The row stays as the record of the leaving. Returns whether this
   * call recorded a leaving (false: no row, or it had already left).
   */
  async unsubscribeByEmail(email: string, now: Date = new Date()): Promise<boolean> {
    const address = email.trim().toLowerCase()
    if (!address) return false
    const [row] = (await this.listNewsletterSubscribers({ email: address }, { take: 1 })) as unknown as SubscriberRow[]
    if (!row || row.status === "unsubscribed") return false
    // before AND after the write, as every change (`markSubscriberForSync`)
    await this.markForBrevoSync(row.id)
    await this.updateNewsletterSubscribers([
      { id: row.id, status: "unsubscribed", unsubscribed_at: now, confirmation_token_hash: null, unsubscribed_via: "account_deleted" },
    ])
    await this.markForBrevoSync(row.id)
    return true
  }

  /**
   * A LEAVING BREVO REPORTED (S2), recorded only after the caller has checked it against Brevo itself. Only a CONFIRMED subscriber can
   * leave this way: a pending or already left one is not touched. Returns whether this call recorded it. Like the shop's own link, it
   * marks the Brevo copy before and after its write.
   */
  async unsubscribeViaBrevo(id: string, now: Date = new Date()): Promise<boolean> {
    const [row] = (await this.listNewsletterSubscribers({ id }, { take: 1 })) as unknown as SubscriberRow[]
    if (!row || row.status !== "confirmed") return false
    // before AND after the write, as every change (`markSubscriberForSync`)
    await this.markForBrevoSync(row.id)
    await this.updateNewsletterSubscribers([
      { id: row.id, status: "unsubscribed", unsubscribed_at: now, confirmation_token_hash: null, unsubscribed_via: "brevo" },
    ])
    await this.markForBrevoSync(row.id)
    return true
  }

  /**
   * A leaving the old list's export reports after the load (`newsletter-import`): only a row still confirmed, and only when the
   * leaving is later than its confirmation.
   */
  async unsubscribeViaImport(id: string, leftAt: Date): Promise<boolean> {
    const [row] = (await this.listNewsletterSubscribers({ id }, { take: 1 })) as unknown as SubscriberRow[]
    if (!row || !leftSince(leftAt, row as never)) return false
    await this.markForBrevoSync(row.id)
    await this.updateNewsletterSubscribers([
      { id: row.id, status: "unsubscribed", unsubscribed_at: leftAt, confirmation_token_hash: null, unsubscribed_via: "import" },
    ])
    await this.markForBrevoSync(row.id)
    return true
  }

  /**
   * The take-back's delete (`newsletter-import/takeback`): only a row that is STILL confirmed, from that source and with that consent
   * version, asked and written in one statement, so a leaving that arrives during a run is never deleted.
   */
  @InjectManager()
  async softDeleteIfStillConfirmed(
    id: string,
    from: { source: string; consent_version: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.softDeleteIfStillConfirmed_(id, from, sharedContext)
  }

  @InjectTransactionManager()
  protected async softDeleteIfStillConfirmed_(
    id: string,
    from: { source: string; consent_version: string },
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    const deleted = await syncKnex(sharedContext).raw(
      `update newsletter_subscriber set deleted_at = now(), updated_at = now()
        where id = ? and status = 'confirmed' and source = ? and consent_version = ? and deleted_at is null
        returning id`,
      [id, from.source, from.consent_version]
    )
    return deleted.rows.length > 0
  }

  /** The subscriber changed: Brevo must get its current state (`markSubscriberForSync`, one statement). */
  @InjectManager()
  async markForBrevoSync(subscriberId: string, @MedusaContext() sharedContext: Context = {}): Promise<void> {
    await this.markForBrevoSync_(subscriberId, sharedContext)
  }

  @InjectTransactionManager()
  protected async markForBrevoSync_(subscriberId: string, @MedusaContext() sharedContext: Context = {}): Promise<void> {
    await markSubscriberForSync(syncKnex(sharedContext), subscriberId, generateEntityId(undefined, "nlbrevo"))
  }

  /** The job's claim on up to `limit` due rows (`claimDueSyncs`, one statement). */
  @InjectManager()
  async claimBrevoSyncs(limit: number, @MedusaContext() sharedContext: Context = {}): Promise<ClaimedSync[]> {
    return await this.claimBrevoSyncs_(limit, sharedContext)
  }

  @InjectTransactionManager()
  protected async claimBrevoSyncs_(limit: number, @MedusaContext() sharedContext: Context = {}): Promise<ClaimedSync[]> {
    return claimDueSyncs(syncKnex(sharedContext), limit)
  }

  /** A send that went through (`finishSyncSent`): `false` when the subscriber changed meanwhile and the row stays dirty. */
  @InjectManager()
  async finishBrevoSyncSent(
    claim: Pick<ClaimedSync, "id" | "dirty_at">,
    action: "upsert" | "remove",
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.finishBrevoSyncSent_(claim, action, sharedContext)
  }

  @InjectTransactionManager()
  protected async finishBrevoSyncSent_(
    claim: Pick<ClaimedSync, "id" | "dirty_at">,
    action: "upsert" | "remove",
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return finishSyncSent(syncKnex(sharedContext), claim, action)
  }

  /** A send that failed (`finishSyncFailed`): retried later, or dead after too many. */
  @InjectManager()
  async finishBrevoSyncFailed(
    claim: Pick<ClaimedSync, "id" | "dirty_at" | "attempts">,
    failureKind: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<"retry" | "dead" | "changed"> {
    return await this.finishBrevoSyncFailed_(claim, failureKind, sharedContext)
  }

  @InjectTransactionManager()
  protected async finishBrevoSyncFailed_(
    claim: Pick<ClaimedSync, "id" | "dirty_at" | "attempts">,
    failureKind: string,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<"retry" | "dead" | "changed"> {
    return finishSyncFailed(syncKnex(sharedContext), claim, failureKind)
  }
}

export default NewsletterModuleService
