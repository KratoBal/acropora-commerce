import { handSettledAmount, isHandSettled, markAfterClose, openAmount, reopenedMark } from "../hand-refund-mark"

/*
  Card 909d3764, acrobot 85514: once settled, always settled. WHAT TURNS IT RED: a settlement forgotten when the mark is opened again, so its
  money is asked for a second time or sent to the card as well; an amount asked for that a person has sent.
*/
const NOW = new Date("2026-12-29T12:00:00Z")
const settled = { credit_lines: 2, captured_unrefunded: 3000, at: "a", settled_at: "t1", settled_by: "Kati", settled_note: "n" }

it("a settled mark: its amount is sent back, nothing is open", () => {
  expect([isHandSettled(settled), handSettledAmount(settled), openAmount(settled)]).toEqual([true, 3000, 0])
})

it("part of it had gone back through the shop before a person settled the rest: only the rest counts", () => {
  expect(handSettledAmount({ ...settled, settled_amount: 1000 })).toBe(1000)
})

it("opened again: the settlement is history and still counts, through any number of openings", () => {
  const once = reopenedMark(settled, 500, NOW)
  expect(once).toEqual({
    credit_lines: 2,
    captured_unrefunded: 500,
    at: NOW.toISOString(),
    settled_before: [{ amount: 3000, settled_at: "t1", settled_by: "Kati", settled_note: "n" }],
  })
  expect([isHandSettled(once), handSettledAmount(once), openAmount(once)]).toEqual([true, 3000, 500])
  const twice = reopenedMark({ ...once, settled_at: "t2", settled_amount: 400 }, 100, NOW)
  expect([handSettledAmount(twice), openAmount(twice)]).toEqual([3400, 100])
  expect(twice).not.toHaveProperty("settled_amount")
})

it("an unsuccessful close after a settlement asks only for the rest, and keeps what the mark knew", () => {
  const before = { ...settled, failed_refunds: ["ref_1"] }
  expect(markAfterClose(before, { credit_lines: 1, captured_unrefunded: 5000 }, NOW)).toMatchObject({
    credit_lines: 1,
    captured_unrefunded: 2000,
    failed_refunds: ["ref_1"],
    settled_before: [{ amount: 3000 }],
  })
  expect(markAfterClose(before, { credit_lines: 1, captured_unrefunded: 3000 }, NOW).captured_unrefunded).toBe(0)
  expect(markAfterClose(undefined, { credit_lines: 1, captured_unrefunded: 3000 }, NOW)).toEqual({ credit_lines: 1, captured_unrefunded: 3000, at: NOW.toISOString() })
})

it("no mark, or a broken one: nothing settled, nothing open", () => {
  for (const mark of [undefined, null, "x", [], {}, { captured_unrefunded: "x" }]) expect([isHandSettled(mark), handSettledAmount(mark), openAmount(mark)]).toEqual([false, 0, 0])
})
