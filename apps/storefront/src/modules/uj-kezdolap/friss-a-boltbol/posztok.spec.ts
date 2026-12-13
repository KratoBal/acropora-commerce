import { describe, expect, it } from "vitest"

import { facebookCim, frissPosztok } from "./posztok"

const poszt = (over: Record<string, unknown> = {}) => ({
  image_url: "https://os.example/public/article-images/img_1",
  text: "Friss szállítmány érkezett.",
  url: "https://www.facebook.com/acropora/posts/1",
  published_at: "2026-12-13T10:00:00Z",
  ...over,
})

/**
 * A FRISS A BOLTBOL POSZTJAINAK SZURESE A KIRAKATBAN (cac48419). A backend validal, de a kirakat azt rajzolja linkke es kepp, ezert nem bizik meg benne. MI PIROSIT: ha a
 * nem Facebook-hoszt, a nem https, a hasonlo host, a hitelesites vagy a szokoz a linkbe jutna; ha a http-s vagy szokozos kep bekerulne; ha a rossz idoformaju poszt bejutna; ha a hatos hatar
 * nem allna; ha a nem lista bemenet kivetel lenne; ha az ures szovegu (csak kepes) poszt kiesne; ha a sorrend megvaltozna.
 */
describe("facebookCim", () => {
  it("an https address on a Facebook host only", () => {
    for (const ok of [
      "https://www.facebook.com/a/posts/1",
      "https://facebook.com/a/posts/1",
      "https://m.facebook.com/a/posts/1",
    ])
      expect(facebookCim(ok)).not.toBeNull()
    for (const rossz of [
      "http://www.facebook.com/a",
      "https://facebook.com.evil.example/a",
      "https://www.facebook.com@evil.example/a",
      "https://user:pw@www.facebook.com/a",
      "https://evil.example/www.facebook.com",
      "javascript:alert(1)",
      "https://www.facebook.com/a b",
      "/hu/store",
      "",
      null,
      42,
    ])
      expect([rossz, facebookCim(rossz)]).toEqual([rossz, null])
  })
})

describe("frissPosztok", () => {
  it("keeps well-formed posts in the OS's order, an empty text included", () => {
    const a = poszt()
    const b = poszt({
      url: "https://www.facebook.com/acropora/posts/2",
      text: "",
    })
    expect(frissPosztok([a, b])).toEqual([
      { ...a, url: "https://www.facebook.com/acropora/posts/1" },
      { ...b, url: "https://www.facebook.com/acropora/posts/2" },
    ])
  })

  it("drops a post with a bad link, image, text or day", () => {
    const rosszak = [
      poszt({ url: "https://evil.example/x" }),
      poszt({ image_url: "http://os.example/x.jpg" }),
      poszt({ image_url: "https://os.example/a b.jpg" }),
      poszt({ image_url: "" }),
      poszt({ text: 5 }),
      poszt({ text: "a".repeat(301) }),
      poszt({ published_at: "tegnap" }),
      poszt({ published_at: "2026-12-13T10:00:00+01:00" }),
      null,
      "szöveg",
    ]
    expect(frissPosztok([...rosszak, poszt()])).toHaveLength(1)
  })

  it("at most six", () => {
    expect(frissPosztok(Array.from({ length: 9 }, () => poszt()))).toHaveLength(
      6,
    )
  })

  it("a non-list is an empty list", () => {
    for (const x of [null, undefined, {}, "x", 3])
      expect(frissPosztok(x)).toEqual([])
  })
})
