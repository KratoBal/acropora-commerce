import { MedusaError } from "@medusajs/framework/utils"

import {
  OrderBusinessStatus,
  OrderBusinessStatusActor,
  OrderBusinessStatusSource,
} from "./types"

type AllowedTransition = {
  to: OrderBusinessStatus
  actors: OrderBusinessStatusActor[]
}

const transitions: Record<OrderBusinessStatus, AllowedTransition[]> = {
  // `system` closes only an order whose payment link ran out (source
  // `payment_deadline`, checked below), and only before it left the shop
  pending_processing: [
    { to: "confirmed", actors: ["admin"] },
    // The direct step stays: whether Visszaigazolva is mandatory is not decided.
    { to: "stocking", actors: ["admin"] },
    { to: "closed_unsuccessfully", actors: ["admin", "system"] },
  ],
  confirmed: [
    { to: "stocking", actors: ["admin"] },
    // Straight to Kiszállítás once the invoice and the parcel stand (Balázs, 2026-12-17 21:04 UTC: "ha kiállítom a számlát és
    // megcsinálom a csomagot, akkor lehetne egyből választani a kiszállítást"). The OS's shipping gate holds the step as before
    // (an issued invoice and a parcel with a tracking number, or its logged override), and the OS offers it from here only when
    // the gate already holds; the capture runs on the target status, wherever the order comes from.
    { to: "out_for_delivery", actors: ["admin"] },
    { to: "closed_unsuccessfully", actors: ["admin", "system"] },
  ],
  stocking: [
    { to: "out_for_delivery", actors: ["admin"] },
    { to: "ready_for_pickup", actors: ["admin"] },
    { to: "closed_unsuccessfully", actors: ["admin", "system"] },
  ],
  out_for_delivery: [
    { to: "closed", actors: ["carrier", "admin"] },
    { to: "closed_unsuccessfully", actors: ["carrier", "admin"] },
  ],
  ready_for_pickup: [
    { to: "closed", actors: ["admin"] },
    { to: "closed_unsuccessfully", actors: ["admin"] },
  ],
  closed: [],
  // ONE of the two, by the order's past (`allowedFrom`): to Visszaigazolva when it was never confirmed, to Készletezés alatt when it was
  closed_unsuccessfully: [
    { to: "confirmed", actors: ["admin"] },
    { to: "stocking", actors: ["admin"] },
  ],
}

/**
 * A REOPENED ORDER THAT WAS NEVER CONFIRMED GOES THROUGH VISSZAIGAZOLVA (card 7b11a5c8): the terms make the contract with the confirming
 * letter, and from Készletezés alatt that letter can no longer be sent. One that was confirmed goes back to Készletezés alatt as before,
 * so its customer gets no second confirmation. `confirmedBefore`: the order's history has a step to Visszaigazolva.
 */
const allowedFrom = (from: OrderBusinessStatus, confirmedBefore: boolean): AllowedTransition[] =>
  from === "closed_unsuccessfully"
    ? transitions[from].filter(({ to }) => (to === "confirmed") !== confirmedBefore)
    : transitions[from]

/**
 * Where an order may go next from `from`, for `actor`, in the table's order.
 * The OS offers only these in its "Státusz módosítása" list.
 */
export const nextBusinessStatuses = (
  from: OrderBusinessStatus,
  actor: OrderBusinessStatusActor,
  confirmedBefore: boolean,
): OrderBusinessStatus[] =>
  allowedFrom(from, confirmedBefore)
    .filter((transition) => transition.actors.includes(actor))
    .map((transition) => transition.to)

export const assertBusinessStatusTransition = ({
  from,
  to,
  actor,
  source,
  confirmedBefore,
}: {
  from: OrderBusinessStatus | null
  to: OrderBusinessStatus
  actor: OrderBusinessStatusActor
  source: OrderBusinessStatusSource
  /** The order's history has a step to Visszaigazolva; only a reopening looks at it (`allowedFrom`). */
  confirmedBefore: boolean
}): void => {
  if (from === null) {
    if (
      to === "pending_processing" &&
      actor === "system" &&
      source === "order_created"
    ) {
      return
    }

    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Only a newly created order may enter Feldolgozásra vár",
    )
  }

  const allowed = allowedFrom(from, confirmedBefore).find((transition) => transition.to === to)

  if (!allowed && from === "closed_unsuccessfully" && to === "stocking") {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Ez a rendelés még nem volt visszaigazolva, ezért a Visszaigazolva állapotba nyitható vissza: akkor megy ki a visszaigazoló levél.",
    )
  }

  if (!allowed) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${from} cannot transition to ${to}`,
    )
  }

  // the system's only close is the payment deadline's (plan 2.5, decision 2)
  if (actor === "system" && source !== "payment_deadline") {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      `system cannot transition ${from} to ${to} from ${source}`,
    )
  }

  if (!allowed.actors.includes(actor)) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      `${actor} cannot transition ${from} to ${to}`,
    )
  }
}
