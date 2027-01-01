import { AdminPostOrderCustomLine } from "../validators"

const BODY = {
  request_id: "7f0b3b0e-1111-4222-8333-444455556666",
  title: "  Egyedi állvány <nagy>  ",
  quantity: 2,
  unit_price: 1000,
  expected_total: 10_000,
  actor: "usr_1",
}

describe("AdminPostOrderCustomLine", () => {
  it("takes a good body, with the title trimmed and markup left as text", () => {
    expect(AdminPostOrderCustomLine.parse(BODY).title).toBe("Egyedi állvány <nagy>")
    expect(AdminPostOrderCustomLine.safeParse({ ...BODY, unit_price: 0, quantity: 999 }).success).toBe(true)
  })

  it.each([
    ["no request id", { request_id: "abc" }],
    ["empty title", { title: "   " }],
    ["too long title", { title: "a".repeat(201) }],
    ["a line break", { title: "egy\nkettő" }],
    ["a control character", { title: "egy\u0007" }],
    ["a line separator", { title: "egy\u2028kettő" }],
    ["zero pieces", { quantity: 0 }],
    ["half a piece", { quantity: 1.5 }],
    ["too many pieces", { quantity: 1000 }],
    ["a negative price", { unit_price: -1 }],
    ["a price in fractions", { unit_price: 10.5 }],
    ["a mistyped zero", { unit_price: 2_000_001 }],
    ["no actor", { actor: "" }],
    ["an unknown field", { variant_id: "v_1" }],
  ])("refuses %s", (_name, over) => {
    expect(AdminPostOrderCustomLine.safeParse({ ...BODY, ...over }).success).toBe(false)
  })
})
