/**
 * THE HAND-REFUND MARK ON AN ORDER (`GIVEN_BACK_METADATA_KEY`), and how much of it a person has settled. It is written by the unsuccessful
 * close, by the money check after a cancel, and by the failed-refund check (card 909d3764); a person settles it (`manual-refund-settle.ts`).
 *
 * ONCE SETTLED, ALWAYS SETTLED (acrobot 85514). The same order can be asked for money a second time, when another refund of it fails. What a
 * person sent back earlier then moves into `settled_before`, and every reader counts it as sent back: money a bank transfer returned is never
 * asked for again, and never sent to the card.
 */
export type SettledPart = { amount: number; settled_at: string; settled_by?: unknown; settled_note?: unknown }
export type HandRefundMark = Record<string, unknown>

const objectOf = (mark: unknown): Record<string, any> =>
  mark && typeof mark === "object" && !Array.isArray(mark) ? (mark as Record<string, any>) : {}
const amountOf = (value: unknown) => (Number(value) > 0 ? Number(value) : 0)

/** Every part a person has settled, the current one last. */
const settledParts = (mark: Record<string, any>): SettledPart[] => [
  ...(Array.isArray(mark.settled_before) ? mark.settled_before : []),
  ...(typeof mark.settled_at === "string" && mark.settled_at
    ? [
        {
          // the amount at the settlement; on a mark from before card 909d3764 only what was asked for is known
          amount: amountOf(mark.settled_amount ?? mark.captured_unrefunded),
          settled_at: mark.settled_at,
          settled_by: mark.settled_by,
          ...(mark.settled_note ? { settled_note: mark.settled_note } : {}),
        },
      ]
    : []),
]

/** The mark with parts a person had sent back before there was a mark: on a live order they stand on its note (`failed-refunds.ts`). */
export const withSettledParts = (mark: unknown, parts: readonly SettledPart[]): HandRefundMark => {
  const old = objectOf(mark)
  return parts.length ? { ...old, settled_before: [...(Array.isArray(old.settled_before) ? old.settled_before : []), ...parts] } : old
}

/** How much a person sent back by hand, all settlements of the order together. */
export const handSettledAmount = (mark: unknown): number =>
  settledParts(objectOf(mark)).reduce((total, part) => total + amountOf(part?.amount), 0)

export const isHandSettled = (mark: unknown): boolean => settledParts(objectOf(mark)).length > 0

/** The amount still asked for. */
export const openAmount = (mark: unknown): number => {
  const old = objectOf(mark)
  return typeof old.settled_at === "string" && old.settled_at ? 0 : amountOf(old.captured_unrefunded)
}

/** The mark asking for `amount`, with everything it said before; earlier settlements are kept as history. */
export const reopenedMark = (mark: unknown, amount: number, now: Date): HandRefundMark => {
  const old = objectOf(mark)
  const { settled_at: _at, settled_by: _by, settled_note: _note, settled_amount: _amount, ...rest } = old
  const settled = settledParts(old)
  return {
    credit_lines: 0,
    ...rest,
    captured_unrefunded: amount,
    at: now.toISOString(),
    ...(settled.length ? { settled_before: settled } : {}),
  }
}

/** The mark of an unsuccessful close: what a person has sent back by hand stays on it, and is not asked for again. */
export const markAfterClose = (mark: unknown, trace: { credit_lines: number; captured_unrefunded: number }, now: Date): HandRefundMark => ({
  ...reopenedMark(mark, Math.max(0, trace.captured_unrefunded - handSettledAmount(mark)), now),
  credit_lines: trace.credit_lines,
})
