import { GIVEN_BACK_METADATA_KEY } from "./cancel-on-unsuccessful-close"
import { handSettledAmount, isHandSettled } from "./hand-refund-mark"

/** Cancelled in Medusa, or closed as unsuccessful (which may not cancel: a shipped parcel's order). */
export const isCalledOff = (order: { status?: string | null }, business: string | null): boolean =>
  order.status === "canceled" || business === "closed_unsuccessfully"

/** A person marked a hand refund of the order done (`manual-refund-settle.ts`), now or before it was asked for money again. */
export const settledByHand = (metadata: Record<string, unknown> | null | undefined): boolean =>
  isHandSettled(metadata?.[GIVEN_BACK_METADATA_KEY])

/** How much of the captured money came back by hand. */
export const settledByHandAmount = (metadata: Record<string, unknown> | null | undefined): number =>
  handSettledAmount(metadata?.[GIVEN_BACK_METADATA_KEY])
