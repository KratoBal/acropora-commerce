/**
 * THE DESCRIPTION'S LINE-BREAK RUNS ON THE A v2 PAGE (card e9517f61, round 4). The supplier texts come in as plain text with `<br />` as the only separator, and a run of six to nine breaks (a stripped table, an
 * empty heading) leaves a screen-high hole between two paragraphs. On the A v2 page a run of three or more breaks becomes ONE paragraph break (two), and breaks at the very start or end are dropped. Nothing else is
 * touched: no word, no tag other than the breaks, and the old `/termek/` pages never call this (the shared `sanitizeDescription` stays as it is).
 */
export function kompaktLeiras<T extends string | null | undefined>(
  leiras: T,
): T {
  if (typeof leiras !== "string") return leiras
  const br = String.raw`<br\s*\/?>`
  return leiras
    .replace(new RegExp(`(?:${br}\\s*){3,}`, "gi"), "<br /><br />")
    .replace(new RegExp(`^(?:\\s*${br})+\\s*`, "i"), "")
    .replace(new RegExp(`(?:\\s*${br})+\\s*$`, "i"), "") as T
}
