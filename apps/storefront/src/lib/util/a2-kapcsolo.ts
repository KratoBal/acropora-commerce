/**
 * THE SWITCH OF THE A v2 PAGES (card e9517f61; promised to Balázs through acrobot 71576, 2026-12-13): the A pages live at
 * `/{country}/uj-kezdolap` and `/{country}/uj-termek/{handle}` while they are a preview (not indexed). On the switch they take the
 * CURRENT addresses, `/{country}` and `/{country}/termek/{handle}`, and the preview addresses answer a 301 to them (not a 404).
 * It is ONE switch, not a route rename: `ACROPORA_A2_AKTIV=true` in the environment, read by the middleware on every request.
 *
 *   off  the old pages stay at their addresses; the preview addresses answer 200 with `X-Robots-Tag: noindex, nofollow`
 *   on   the final addresses are REWRITTEN to the A pages (the address in the browser and for the search engines stays the final
 *        one), and the preview addresses are 301 to the final ones
 *
 * The rewrite keeps the A pages' own route group (frame, layout), so there is no second copy of a page. The canonical address of the
 * A pages is the final one in BOTH states (their metadata is the old pages' own), and the sitemap lists only final addresses.
 * These are the pure functions; the middleware applies them.
 */
export const A2_KAPCSOLO = "ACROPORA_A2_AKTIV"

/** Only the exact `true` switches it on; anything else (missing, `1`, `TRUE`) is off. */
export const a2Aktiv = (env: Record<string, string | undefined>): boolean =>
  env[A2_KAPCSOLO] === "true"

const ORSZAG = "[a-z]{2}(?:-[a-z]{2})?"
const KEZDOLAP = new RegExp(`^/(${ORSZAG})/?$`, "i")
const TERMEK = new RegExp(`^/(${ORSZAG})/termek/([^/]+)/?$`, "i")
const UJ_KEZDOLAP = new RegExp(`^/(${ORSZAG})/uj-kezdolap/?$`, "i")
const UJ_TERMEK = new RegExp(`^/(${ORSZAG})/uj-termek/([^/]+)/?$`, "i")

/** The final address's internal A page, or `null` when the address has no A page. */
export function a2Belso(pathname: string): string | null {
  const kezdolap = KEZDOLAP.exec(pathname)
  if (kezdolap) return `/${kezdolap[1]}/uj-kezdolap`
  const termek = TERMEK.exec(pathname)
  if (termek) return `/${termek[1]}/uj-termek/${termek[2]}`
  return null
}

/** The final address of a preview address, or `null` when the address is not a preview one. */
export function a2Vegleges(pathname: string): string | null {
  const kezdolap = UJ_KEZDOLAP.exec(pathname)
  if (kezdolap) return `/${kezdolap[1]}`
  const termek = UJ_TERMEK.exec(pathname)
  if (termek) return `/${termek[1]}/termek/${termek[2]}`
  return null
}
