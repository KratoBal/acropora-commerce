/**
 * What a step's title carries so that the step change can find it (`modules/checkout/components/lepes-gorditas`): the step's
 * name, a focus target outside the tab order, and the room left above it when it is scrolled to.
 */
export const lepesCim = (
  lepes: "address" | "delivery" | "payment" | "review",
) =>
  ({
    "data-lepes-cim": lepes,
    tabIndex: -1,
    style: { scrollMarginTop: lepes === "payment" ? 96 : 32 },
  }) as const
