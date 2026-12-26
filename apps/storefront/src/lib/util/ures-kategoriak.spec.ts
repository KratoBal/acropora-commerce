import { describe, expect, it } from "vitest"

import { uresKategoriak } from "./ures-kategoriak"

/** WHAT TURNS IT RED: an empty child or grandchild not collected, or a category with products collected. */
describe("uresKategoriak", () => {
  it("collects the marked ids on every level of the tree", () => {
    const fa = [
      {
        id: "gyoker",
        empty: false,
        category_children: [
          { id: "ures", empty: true },
          {
            id: "tele",
            empty: false,
            category_children: [{ id: "ures-unoka", empty: true }],
          },
          { id: "jeloletlen" },
        ],
      },
    ]
    expect(Array.from(uresKategoriak(fa))).toEqual(["ures", "ures-unoka"])
  })
})
