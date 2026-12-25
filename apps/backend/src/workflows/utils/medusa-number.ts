import { MathBN, MedusaError } from "@medusajs/framework/utils"

/**
 * A QUANTITY OR AN AMOUNT FROM `query.graph`, AS A PLAIN NUMBER.
 *
 * Measured on the test shop (2026-10-06, a split of order #50): the loader's
 * `Number(item.quantity)` was NaN. The split went on with it, the remaining
 * quantity reached Medusa as null ("Quantity of item ... is required"), and
 * the moved line's price was null as well. Medusa's own workflows never read
 * these values with `Number()`; they go through `MathBN`, which takes a
 * number, a numeric string, a BigNumber or its raw `{ value, precision }`
 * record (raw record: `Number()` NaN, `MathBN` the value, measured).
 *
 * A missing value throws instead of counting as 0: `MathBN.convert(undefined)`
 * is a silent 0, and a quantity of 0 would plan a wrong split just as quietly.
 */
export const medusaNumber = (value: unknown, what: string): number => {
  if (value === undefined || value === null) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `${what} was not loaded`)
  }
  let converted: ReturnType<typeof MathBN.convert>
  try {
    converted = MathBN.convert(value as Parameters<typeof MathBN.convert>[0])
  } catch {
    // Medusa 2.22 (bignumber.js 11) THROWS "[BigNumber Error] Not a number" for a non-numeric string,
    // where 2.20 returned a NaN BigNumber: both end here as the same named error.
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `${what} is not a number`)
  }
  if (!converted.isFinite()) {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, `${what} is not a number`)
  }
  return converted.toNumber()
}

/**
 * AN ORDER'S TOTAL, to the fillér. Medusa sums it from net parts, and an order a coupon and a gift card paid in full can
 * read `-6.1e-21` instead of 0 (test shop, order #332, 2026-12-25): printed it is "0 Ft", compared it is not zero, so the
 * mail named no way of paying. Also never a negative zero, which formats as "-0".
 */
export const orderTotalNumber = (value: unknown, what: string): number =>
  Math.round(medusaNumber(value, what) * 100) / 100 || 0
