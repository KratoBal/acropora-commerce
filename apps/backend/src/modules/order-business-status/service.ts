import { Context } from "@medusajs/framework/types"
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils"

import OrderBusinessStatusHistory from "./models/order-business-status-history"
import OrderBusinessStatusModel from "./models/order-business-status"
import { moveStatusFrom, type MoveKnex } from "./move"
import { assertBusinessStatusTransition } from "./transitions"
import {
  OrderBusinessStatus,
  OrderBusinessStatusActor,
  OrderBusinessStatusSource,
} from "./types"

export type TransitionOrderBusinessStatusInput = {
  order_id: string
  to: OrderBusinessStatus
  actor: OrderBusinessStatusActor
  source: OrderBusinessStatusSource
}

/** Two moves of one order at once: the later one changed nothing. The admin route answers it as it stands (`answerRefusal`). */
const movedMeanwhile = () =>
  new MedusaError(
    MedusaError.Types.CONFLICT,
    "A rendelés állapota közben megváltozott, ezért ez a lépés nem történt meg. Töltsd újra a rendelést, és onnan folytasd.",
  )

class OrderBusinessStatusModuleService extends MedusaService({
  OrderBusinessStatusModel,
  OrderBusinessStatusHistory,
}) {
  /**
   * Moves the order and writes its history row, both or neither. `seen`: the status a check before the move decided on (the reopening's);
   * if the order stands elsewhere by now, the check no longer holds and the move is refused.
   */
  @InjectManager()
  async transitionOrderBusinessStatus(
    input: TransitionOrderBusinessStatusInput & { seen?: string | null },
    @MedusaContext() sharedContext: Context = {},
  ) {
    return await this.transitionOrderBusinessStatus_(input, sharedContext)
  }

  @InjectTransactionManager()
  protected async transitionOrderBusinessStatus_(
    { order_id, to, actor, source, seen }: TransitionOrderBusinessStatusInput & { seen?: string | null },
    @MedusaContext() sharedContext: Context = {},
  ) {
    const { current, from } = await this.assertAllowed_({ order_id, to, actor, source }, sharedContext)
    if (seen !== undefined && seen !== from) throw movedMeanwhile()

    let status: Record<string, unknown>
    if (current && from) {
      const knex = (
        sharedContext.transactionManager as { getTransactionContext(): MoveKnex | undefined } | undefined
      )?.getTransactionContext()
      if (!knex) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "An order is moved only inside a transaction.")
      const updated_at = await moveStatusFrom(knex, current.id, from, to)
      if (!updated_at) throw movedMeanwhile()
      status = { ...current, status: to, updated_at }
    } else {
      status = await this.createOrderBusinessStatusModels({ order_id, status: to }, sharedContext)
    }

    await this.createOrderBusinessStatusHistories(
      { order_id, from_status: from, to_status: to, actor, source },
      sharedContext,
    )

    return status
  }

  /**
   * The transition rules alone, without writing: the workflow asks this BEFORE
   * it captures a payment, so a refused step takes no money.
   */
  async assertTransitionAllowed(input: TransitionOrderBusinessStatusInput): Promise<void> {
    await this.assertAllowed_(input)
  }

  private async assertAllowed_(
    { order_id, to, actor, source }: TransitionOrderBusinessStatusInput,
    sharedContext: Context = {},
  ) {
    const [current] = await this.listOrderBusinessStatusModels({ order_id }, {}, sharedContext)
    const from = (current?.status ?? null) as OrderBusinessStatus | null
    // only a reopening asks the past
    const confirmedBefore =
      from === "closed_unsuccessfully" &&
      (await this.listOrderBusinessStatusHistories({ order_id, to_status: "confirmed" }, { take: 1 }, sharedContext)).length > 0

    assertBusinessStatusTransition({ from, to, actor, source, confirmedBefore })
    return { current, from }
  }

  async retrieveOrderBusinessStatusForOrder(order_id: string) {
    const [status] = await this.listOrderBusinessStatusModels({ order_id })

    if (!status) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `No business status exists for order ${order_id}`,
      )
    }

    const history = await this.listOrderBusinessStatusHistories(
      { order_id },
      { order: { created_at: "ASC" } },
    )

    return { status, history }
  }
}

export default OrderBusinessStatusModuleService
