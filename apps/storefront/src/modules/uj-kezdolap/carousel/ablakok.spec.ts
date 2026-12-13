import { describe, expect, it } from "vitest"

import { ablakok, csempeFajta } from "./ablakok"

/**
 * A CAROUSEL OLDALAI ES A CSEMPE FAJTAJA (A v2; acrobot 71474). MI PIROSIT: ha otdiabol csak egy oldal lenne (a harmadik utani diak kimaradna); ha egy oldalon ures hely lenne; ha a nagy hely
 * nem lepne korbe; ha 1-2 diaval hamis csempe jelenne meg; ha a fajta a cimke ekezete, kis-nagybetuje vagy a YouTube-cim miatt tevedne.
 */
describe("ablakok", () => {
  it("no slides: no page; up to three: one page with exactly those", () => {
    expect(ablakok([])).toEqual([])
    expect(ablakok(["a"])).toEqual([["a"]])
    expect(ablakok(["a", "b"])).toEqual([["a", "b"]])
    expect(ablakok(["a", "b", "c"])).toEqual([["a", "b", "c"]])
  })

  it("four or five slides: one rolling page per slide, every slide takes the large place once, no empty place", () => {
    const negy = ablakok(["a", "b", "c", "d"])
    expect(negy).toEqual([
      ["a", "b", "c"],
      ["b", "c", "d"],
      ["c", "d", "a"],
      ["d", "a", "b"],
    ])
    const ot = ablakok(["a", "b", "c", "d", "e"])
    expect(ot).toHaveLength(5)
    expect(ot.every((oldal) => oldal.length === 3)).toBe(true)
    expect(ot.map((oldal) => oldal[0])).toEqual(["a", "b", "c", "d", "e"])
  })
})

describe("csempeFajta", () => {
  const dia = (eyebrow: string, cta_href: string | null = null) => ({
    eyebrow,
    cta_href,
  })
  it("the label names the kind, accents and case do not matter", () => {
    expect(csempeFajta(dia("ÉLŐLÉNY"))).toBe("eloleny")
    expect(csempeFajta(dia("Élőlények"))).toBe("eloleny")
    expect(csempeFajta(dia("Termék"))).toBe("termek")
    expect(csempeFajta(dia("ReefClub"))).toBe("reefclub")
    expect(csempeFajta(dia("Reef Club"))).toBe("reefclub")
    expect(csempeFajta(dia("YouTube"))).toBe("youtube")
    expect(csempeFajta(dia("Új szállítmány"))).toBe("egyeb")
  })
  it("a YouTube address makes it a video even when the label says something else", () => {
    expect(
      csempeFajta(dia("Ajánló", "https://www.youtube.com/watch?v=x")),
    ).toBe("youtube")
    expect(csempeFajta(dia("Ajánló", "https://youtu.be/x"))).toBe("youtube")
  })
})
