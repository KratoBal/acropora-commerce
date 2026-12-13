/**
 * A SLIDE BUTTON THAT LEADS OUT OF THE SHOP (card e9517f61; Balázs 2026-12-13: "Facebook es youtube mehet", acrobot 71566): only to the shop's own channels,
 * an https address on exactly a YouTube or a Facebook host, no credentials. The backend's slide validator and the OS's say the same; the storefront checks
 * again at the place where the link is drawn (a record is data, not a promise), and draws such a link as an ordinary external one: a new tab,
 * `rel="noopener noreferrer"`, and NOT through the country-prefixing link (which would turn it into `/hu/https:...`).
 */
const CSATORNA_HOSZTOK = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
])

export function kulsoCsatornaCim(ertek: unknown): string | null {
  if (typeof ertek !== "string" || ertek.length > 300 || /\s/.test(ertek))
    return null
  try {
    const url = new URL(ertek)
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      CSATORNA_HOSZTOK.has(url.hostname)
      ? url.toString()
      : null
  } catch {
    return null
  }
}
