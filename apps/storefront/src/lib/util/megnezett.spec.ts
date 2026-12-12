import { describe, expect, it } from "vitest"

import {
  MEGNEZETT_KULCS,
  MEGNEZETT_MAX,
  megnezettFelvesz,
  utolsoMegnezett,
} from "./megnezett"

/**
 * A MEGNEZETT TERMEKEK (A v2). MI PIROSIT: ha a legujabb nem elol allna; ha ugyanaz a termek ketszer szerepelne; ha a lista a hatar fole nonne; ha serult tartalom kivetelt dobna vagy
 * hamis termeket adna; ha ures elozmenyre mondana valamit; ha a tiltott tarolo kivetelt dobna a termeklapon.
 */
const tarolo = (kezdet?: string) => {
  const adat = new Map<string, string>()
  if (kezdet !== undefined) adat.set(MEGNEZETT_KULCS, kezdet)
  return {
    getItem: (k: string) => adat.get(k) ?? null,
    setItem: (k: string, v: string) => void adat.set(k, v),
  }
}

describe("megnezett termekek", () => {
  it("the newest is first, and the same product is listed once", () => {
    const t = tarolo()
    megnezettFelvesz(t, { handle: "a", title: "A" })
    megnezettFelvesz(t, { handle: "b", title: "B" })
    megnezettFelvesz(t, { handle: "a", title: "A" })
    expect(utolsoMegnezett(t)).toEqual({ handle: "a", title: "A" })
    expect(JSON.parse(t.getItem(MEGNEZETT_KULCS)!)).toEqual([
      { handle: "a", title: "A" },
      { handle: "b", title: "B" },
    ])
  })

  it("keeps at most the limit", () => {
    const t = tarolo()
    for (let i = 0; i < MEGNEZETT_MAX + 5; i++)
      megnezettFelvesz(t, { handle: `h${i}`, title: `T${i}` })
    expect(JSON.parse(t.getItem(MEGNEZETT_KULCS)!)).toHaveLength(MEGNEZETT_MAX)
    expect(utolsoMegnezett(t)?.handle).toBe(`h${MEGNEZETT_MAX + 4}`)
  })

  it("an empty history is null; damaged content is empty, not an error, and bad entries are dropped", () => {
    expect(utolsoMegnezett(tarolo())).toBeNull()
    expect(utolsoMegnezett(tarolo("nem json"))).toBeNull()
    expect(utolsoMegnezett(tarolo('{"a":1}'))).toBeNull()
    expect(
      utolsoMegnezett(
        tarolo(
          '[{"handle":3},{"handle":"","title":"x"},{"handle":"j","title":"J"}]',
        ),
      ),
    ).toEqual({ handle: "j", title: "J" })
  })

  it("a blocked or missing storage never throws", () => {
    const rossz = {
      getItem: () => {
        throw new Error("tiltott")
      },
      setItem: () => {
        throw new Error("tiltott")
      },
    }
    expect(() =>
      megnezettFelvesz(rossz, { handle: "a", title: "A" }),
    ).not.toThrow()
    expect(utolsoMegnezett(rossz)).toBeNull()
    expect(() =>
      megnezettFelvesz(undefined, { handle: "a", title: "A" }),
    ).not.toThrow()
    expect(utolsoMegnezett(undefined)).toBeNull()
  })

  it("a product without a handle is not recorded", () => {
    const t = tarolo()
    megnezettFelvesz(t, { handle: "", title: "X" })
    expect(t.getItem(MEGNEZETT_KULCS)).toBeNull()
  })
})
