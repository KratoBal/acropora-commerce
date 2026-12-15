import { Context } from "@medusajs/framework/types"
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"

import { CLAIM_SECONDS, claimUnsentMail } from "./claim"
import { type DiscardKnex, discardUnsentMail } from "./discard"
import UnasClosingSend from "./models/unas-closing-send"
import WebshopMailOutbox from "./models/webshop-mail-outbox"
import { reserveUnasClosingSend, settleUnasClosingSend, unasClosingStates } from "./unas-closing-send"

const knexOf = (sharedContext: Context, what: string): DiscardKnex => {
  const knex = (
    sharedContext.transactionManager as { getTransactionContext(): DiscardKnex | undefined } | undefined
  )?.getTransactionContext()
  if (!knex) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `${what} only inside a transaction.`)
  return knex
}

class WebshopMailOutboxModuleService extends MedusaService({ WebshopMailOutbox, UnasClosingSend }) {
  /**
   * Throws one unsent mail away in ONE conditional statement (see `discardUnsentMail`): `true` when this call discarded it, `false` when it
   * was not there, had gone out, or was discarded before.
   */
  @InjectManager()
  async discardUnsentWebshopMail(
    id: string,
    by: string,
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.discardUnsentWebshopMail_(id, by, now, sharedContext)
  }

  @InjectTransactionManager()
  protected async discardUnsentWebshopMail_(
    id: string,
    by: string,
    now: Date,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    const knex = (
      sharedContext.transactionManager as { getTransactionContext(): DiscardKnex | undefined } | undefined
    )?.getTransactionContext()
    if (!knex)
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A mail is discarded only inside a transaction.")
    return discardUnsentMail(knex, id, by, now)
  }

  /** The job's claim on one unsent mail in ONE conditional statement (see `claimUnsentMail`): `true` when this call took the row. */
  @InjectManager()
  async claimUnsentWebshopMail(
    id: string,
    seconds: number = CLAIM_SECONDS,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.claimUnsentWebshopMail_(id, seconds, sharedContext)
  }

  @InjectTransactionManager()
  protected async claimUnsentWebshopMail_(
    id: string,
    seconds: number,
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    const knex = (
      sharedContext.transactionManager as { getTransactionContext(): DiscardKnex | undefined } | undefined
    )?.getTransactionContext()
    if (!knex)
      throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "A mail is claimed only inside a transaction.")
    return claimUnsentMail(knex, id, seconds)
  }

  /** The closing mail's reservation before the send (`reserveUnasClosingSend`): `true` when THIS call reserved the customer. */
  @InjectManager()
  async reserveUnasClosing(key: string, @MedusaContext() sharedContext: Context = {}): Promise<boolean> {
    return await this.reserveUnasClosing_(key, sharedContext)
  }

  @InjectTransactionManager()
  protected async reserveUnasClosing_(key: string, @MedusaContext() sharedContext: Context = {}): Promise<boolean> {
    return reserveUnasClosingSend(knexOf(sharedContext, "A closing mail is reserved"), key)
  }

  /** The reservation's outcome (`settleUnasClosingSend`): sent, uncertain, or released (deleted) after a sure refusal. */
  @InjectManager()
  async settleUnasClosing(
    key: string,
    outcome: "sent" | "uncertain" | "released",
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return await this.settleUnasClosing_(key, outcome, sharedContext)
  }

  @InjectTransactionManager()
  protected async settleUnasClosing_(
    key: string,
    outcome: "sent" | "uncertain" | "released",
    @MedusaContext() sharedContext: Context = {}
  ): Promise<boolean> {
    return settleUnasClosingSend(knexOf(sharedContext, "A closing mail is settled"), key, outcome)
  }

  @InjectManager()
  async unasClosingStates(@MedusaContext() sharedContext: Context = {}): Promise<Map<string, string>> {
    return await this.unasClosingStates_(sharedContext)
  }

  @InjectTransactionManager()
  protected async unasClosingStates_(@MedusaContext() sharedContext: Context = {}): Promise<Map<string, string>> {
    return unasClosingStates(knexOf(sharedContext, "The closing mails are read"))
  }
}

export default WebshopMailOutboxModuleService
