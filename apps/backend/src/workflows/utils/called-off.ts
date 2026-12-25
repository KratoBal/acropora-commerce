import { GIVEN_BACK_METADATA_KEY } from "./cancel-on-unsuccessful-close"

/** Cancelled in Medusa, or closed as unsuccessful (which may not cancel: a shipped parcel's order). */
export const isCalledOff = (order: { status?: string | null }, business: string | null): boolean =>
  order.status === "canceled" || business === "closed_unsuccessfully"

/** A person marked the hand refund of an unsuccessful close done (`manual-refund-settle.ts`): the captured money is back. */
export const settledByHand = (metadata: Record<string, unknown> | null | undefined): boolean => {
  const mark = metadata?.[GIVEN_BACK_METADATA_KEY] as { settled_at?: unknown } | null | undefined
  return typeof mark?.settled_at === "string" && mark.settled_at !== ""
}
