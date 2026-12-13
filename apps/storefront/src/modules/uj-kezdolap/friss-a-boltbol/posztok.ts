/**
 * THE "FRISS A BOLTBOL" POSTS (card cac48419, Balázs 2026-12-13): the newest Facebook posts tagged #acroporafriss, projected by the OS into the
 * homepage record (`fresh_posts`). The shop's backend validates the record, but the storefront does not trust what it renders into links and images:
 * it keeps only a post whose image is an https address, whose permalink is an https address on a Facebook host (no credentials), whose text is a string
 * and whose day is an ISO UTC time, at most six. The order is the OS's (newest first) and so is the 60-day window: no second source of either here.
 */
export type FriszPoszt = {
  image_url: string
  text: string
  url: string
  published_at: string
}

const FACEBOOK_HOSZTOK = new Set([
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
])
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/
export const LEGFELJEBB_POSZT = 6

export const facebookCim = (ertek: unknown): string | null => {
  if (typeof ertek !== "string" || ertek.length > 2000 || /\s/.test(ertek))
    return null
  try {
    const url = new URL(ertek)
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      FACEBOOK_HOSZTOK.has(url.hostname)
      ? url.toString()
      : null
  } catch {
    return null
  }
}

const httpsKep = (ertek: unknown): string | null =>
  typeof ertek === "string" &&
  ertek.length <= 1000 &&
  /^https:\/\/[^\s]+$/.test(ertek)
    ? ertek
    : null

export function frissPosztok(nyers: unknown): FriszPoszt[] {
  if (!Array.isArray(nyers)) return []
  const kiad: FriszPoszt[] = []
  for (const elem of nyers) {
    const p = (elem ?? {}) as Record<string, unknown>
    const kep = httpsKep(p.image_url)
    const url = facebookCim(p.url)
    if (
      !kep ||
      !url ||
      typeof p.text !== "string" ||
      p.text.length > 300 ||
      typeof p.published_at !== "string" ||
      !ISO_UTC.test(p.published_at)
    )
      continue
    kiad.push({
      image_url: kep,
      text: p.text,
      url,
      published_at: p.published_at,
    })
    if (kiad.length >= LEGFELJEBB_POSZT) break
  }
  return kiad
}
