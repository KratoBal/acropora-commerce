import { signVisitor, verifiedVisitor } from "../storefront-signature"

/** WHAT TURNS THIS RED: a caller who is not the storefront choosing its own guest or address, an old request used again, or a missing secret that opens the door. */
const SECRET = "proba-titok"
const NOW = 1_800_000_000_000
const VISITOR = "a".repeat(32)
const ADDRESS = "b".repeat(32)
const read = (value: string | undefined, secret: string | null = SECRET, now = NOW) => verifiedVisitor(value, secret, now)

describe("the storefront's signature", () => {
  const good = signVisitor(SECRET, NOW / 1000, VISITOR, ADDRESS)

  // the format the storefront's own test holds too (lib/sutyerak/alairas.spec.ts): the two apps cannot import each other
  it("is this exact value", () => {
    expect(good).toBe(`1800000000.${VISITOR}.${ADDRESS}.821cdb71548b5497e6aea57cfeda433cc99c3767482ca258d62af26c36719f65`)
    expect(read(good)).toEqual({ visitor: VISITOR, address: ADDRESS })
  })

  it("holds for five minutes either way", () => {
    expect(read(good, SECRET, NOW + 299_000)).not.toBeNull()
    expect(read(good, SECRET, NOW - 299_000)).not.toBeNull()
    expect(read(good, SECRET, NOW + 301_000)).toBeNull()
    expect(read(good, SECRET, NOW - 301_000)).toBeNull()
  })

  it("nothing else passes", () => {
    const signature = good.split(".")[3]
    for (const bad of [
      undefined,
      "",
      "a.b.c.d",
      good.slice(0, -1),
      `${good}0`,
      `1800000000.${"c".repeat(32)}.${ADDRESS}.${signature}`,
      `1800000000.${VISITOR}.${"c".repeat(32)}.${signature}`,
      `1800000001.${VISITOR}.${ADDRESS}.${signature}`,
      signVisitor("masik-titok", NOW / 1000, VISITOR, ADDRESS),
    ])
      expect(read(bad)).toBeNull()
    expect(read(good, null)).toBeNull()
  })
})
