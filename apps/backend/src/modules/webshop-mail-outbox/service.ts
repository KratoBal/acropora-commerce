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
import WebshopMailOutbox from "./models/webshop-mail-outbox"

class WebshopMailOutboxModuleService extends MedusaService({ WebshopMailOutbox }) {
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
}

export default WebshopMailOutboxModuleService
