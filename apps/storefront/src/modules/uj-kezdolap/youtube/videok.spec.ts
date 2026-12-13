import { afterEach, describe, expect, it, vi } from "vitest"

import {
  bemutatoKep,
  legutobbiVideok,
  videoCim,
  videokFeedbol,
  YOUTUBE_FEED,
} from "./videok"

const bejegyzes = (id: string, cim: string, nap = "2026-12-12") =>
  `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>${cim}</title><published>${nap}T22:24:59+00:00</published></entry>`
const feed = (...b: string[]) =>
  `<?xml version="1.0"?><feed><title>Csatorna</title><published>2013-11-08T17:38:43+00:00</published>${b.join("")}</feed>`

/**
 * A YOUTUBE-SOR ADATA (3. kor). MI PIROSIT: ha a csatorna sajat cime vagy datuma (a feed fejlece) videokent jelenne meg; ha a rossz alaku azonosito (nem 11 karakter, idegen jel) bejutna; ha a kep- es a
 * megnezesi cim a feedbol jonne (azokat az azonositobol epitjuk); ha a cimben az entitasok nem alakulnanak vissza; ha az ismetlodo video ketszer jelenne meg; ha a hatar (negy) nem allna; ha a hiba kivetel lenne.
 */
describe("videokFeedbol", () => {
  it("reads the entries only, newest first as the feed lists them, with the day of publishing", () => {
    expect(
      videokFeedbol(
        feed(
          bejegyzes("fIYRc4ucpko", "Első"),
          bejegyzes("abcdefghijk", "Második", "2026-12-01"),
        ),
      ),
    ).toEqual([
      { id: "fIYRc4ucpko", title: "Első", published: "2026-12-12" },
      { id: "abcdefghijk", title: "Második", published: "2026-12-01" },
    ])
  })

  it("drops a malformed id, a missing title or date, and a repeated video", () => {
    const xml = feed(
      bejegyzes("kicsi", "rövid azonosító"),
      bejegyzes("abc def ghi", "szóköz"),
      bejegyzes("abcdefghij<", "idegen jel"),
      "<entry><yt:videoId>abcdefghijk</yt:videoId><published>2026-12-12T01:00:00+00:00</published></entry>",
      "<entry><yt:videoId>abcdefghijk</yt:videoId><title>Nincs dátum</title></entry>",
      bejegyzes("ABCDEFGHIJK", "Jó"),
      bejegyzes("ABCDEFGHIJK", "Ismétlődő"),
    )
    expect(videokFeedbol(xml)).toEqual([
      { id: "ABCDEFGHIJK", title: "Jó", published: "2026-12-12" },
    ])
  })

  it("turns the XML entities back into text, once", () => {
    const [v] = videokFeedbol(
      feed(
        bejegyzes(
          "abcdefghijk",
          "Tom &amp; Jerry &quot;élő&quot; &#39;x&#39; &lt;b&gt; &amp;amp;",
        ),
      ),
    )
    expect(v?.title).toBe(`Tom & Jerry "élő" 'x' <b> &amp;`)
  })

  it("at most four by default, and the limit is the caller's", () => {
    const sok = feed(
      ...Array.from({ length: 9 }, (_, i) =>
        bejegyzes(`abcdefghij${i}`, `V${i}`),
      ),
    )
    expect(videokFeedbol(sok)).toHaveLength(4)
    expect(videokFeedbol(sok, 2)).toHaveLength(2)
  })

  it("an answer that is not a string, or is oversized, is an empty list", () => {
    expect(videokFeedbol(null)).toEqual([])
    expect(videokFeedbol({})).toEqual([])
    expect(videokFeedbol("x".repeat(1_000_001))).toEqual([])
    expect(videokFeedbol("")).toEqual([])
  })
})

describe("a cimek az azonositobol epulnek", () => {
  it("the thumbnail comes from i.ytimg.com and the watch address from youtube.com", () => {
    expect(bemutatoKep("abcdefghijk")).toBe(
      "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
    )
    expect(videoCim("abcdefghijk")).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk",
    )
  })
})

describe("legutobbiVideok", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("asks the channel's public feed, with a half-hour cache and a timeout", async () => {
    const lekeres = vi.fn(
      async () => new Response(feed(bejegyzes("abcdefghijk", "X"))),
    )
    vi.stubGlobal("fetch", lekeres)
    expect(await legutobbiVideok()).toHaveLength(1)
    const [cim, opciok] = lekeres.mock.calls[0] as unknown as [
      string,
      { next: { revalidate: number }; signal: AbortSignal },
    ]
    expect(cim).toBe(YOUTUBE_FEED)
    expect(cim).toContain("channel_id=UCtQwjyC9gaFl2kPsp5ZVxZQ")
    expect(opciok.next.revalidate).toBe(1800)
    expect(opciok.signal).toBeInstanceOf(AbortSignal)
    expect((opciok as unknown as { redirect: string }).redirect).toBe("error")
  })

  it("an answer that declares itself oversized is refused before its body is read", async () => {
    const torzs = vi.fn(async () => feed(bejegyzes("abcdefghijk", "X")))
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        headers: new Headers({ "content-length": "1000001" }),
        text: torzs,
      })),
    )
    expect(await legutobbiVideok()).toEqual([])
    expect(torzs).not.toHaveBeenCalled()
  })

  it("a failure, a non-200 answer and a timeout are an empty list, never an exception", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("nincs", { status: 404 })),
    )
    expect(await legutobbiVideok()).toEqual([])
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("hálózat")
      }),
    )
    expect(await legutobbiVideok()).toEqual([])
  })
})
