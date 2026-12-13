/**
 * THE YOUTUBE ROW'S DATA (card e9517f61, 3. kor; Balázs 2026-12-13 16:40 UTC: "Facebook es youtube mehet", the outbound host youtube.com is allowed): the channel's PUBLIC feed, read on the server. No API key, no
 * account, nothing of a visitor goes anywhere (the browser only loads the thumbnails from `i.ytimg.com` and follows the links the visitor clicks).
 *
 * The feed is outside text, so it is read narrowly: only an entry with a well-formed 11-character video id counts, the thumbnail and the watch address are BUILT from that id (never taken from the feed), and
 * anything that is not the expected shape, a failed fetch, a slow answer or an oversized body is an empty list: the row simply does not appear.
 */
export const YOUTUBE_CSATORNA = "UCtQwjyC9gaFl2kPsp5ZVxZQ"
export const YOUTUBE_FEED = `https://www.youtube.com/feeds/videos.xml?channel_id=${YOUTUBE_CSATORNA}`
export const YOUTUBE_CSATORNA_CIM = `https://www.youtube.com/channel/${YOUTUBE_CSATORNA}`

export type Video = {
  id: string
  title: string
  /** `YYYY-MM-DD`, the day the video was published (UTC). */
  published: string
}

const AZONOSITO = /^[A-Za-z0-9_-]{11}$/
const LEGFELJEBB_MERET = 1_000_000

const ENTITASOK: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&#x27;": "'",
}

const dekodol = (szoveg: string): string =>
  szoveg.replace(
    /&(?:amp|lt|gt|quot|apos|#39|#x27);/g,
    (e) => ENTITASOK[e] ?? e,
  )

export function videokFeedbol(xml: unknown, legfeljebb = 4): Video[] {
  if (typeof xml !== "string" || xml.length > LEGFELJEBB_MERET) return []
  const videok: Video[] = []
  for (const blokk of xml.split("<entry>").slice(1)) {
    const lezaras = blokk.indexOf("</entry>")
    const bejegyzes = lezaras === -1 ? blokk : blokk.slice(0, lezaras)
    const id = /<yt:videoId>([^<]*)<\/yt:videoId>/.exec(bejegyzes)?.[1]?.trim()
    const cim = /<title>([^<]*)<\/title>/.exec(bejegyzes)?.[1]
    const nap = /<published>(\d{4}-\d{2}-\d{2})T[^<]*<\/published>/.exec(
      bejegyzes,
    )?.[1]
    if (!id || !AZONOSITO.test(id) || !cim?.trim() || !nap) continue
    if (videok.some((v) => v.id === id)) continue
    videok.push({ id, title: dekodol(cim).trim(), published: nap })
    if (videok.length >= legfeljebb) break
  }
  return videok
}

/** The newest videos of the channel, or an empty list on any failure. Cached for half an hour. */
export async function legutobbiVideok(legfeljebb = 4): Promise<Video[]> {
  try {
    const valasz = await fetch(YOUTUBE_FEED, {
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(4000),
      // a redirect is an error: the feed address is fixed and trusted, a redirect would be a surprise
      redirect: "error",
    })
    if (!valasz.ok) return []
    // an oversized answer is refused BEFORE its body is read
    if (Number(valasz.headers.get("content-length")) > LEGFELJEBB_MERET)
      return []
    return videokFeedbol(await valasz.text(), legfeljebb)
  } catch {
    return []
  }
}

/** The thumbnail and the watch address are built from the id, never taken from the feed. */
export const bemutatoKep = (id: string): string =>
  `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
export const videoCim = (id: string): string =>
  `https://www.youtube.com/watch?v=${id}`
