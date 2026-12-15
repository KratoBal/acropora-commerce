/**
 * A TELEFON PLATFORMJA A BONGESZO AZONOSITOJABOL (card cbbf69e9): iPhone-on az Apple Wallet linkje, Androidon a Google-e, mashol (asztal, tablet, ismeretlen) mindketto.
 * Az iPad ma Mac-kent azonositja magat, ezert asztali nezetet kap (mindket gomb): nem hiba, csak tobb. A fiok lapja vevofuggo (munkamenet), tehat a fejlec olvashato.
 */
export type TelefonPlatform = "ios" | "android" | "mas"

export function telefonPlatform(
  userAgent: string | null | undefined,
): TelefonPlatform {
  const ua = userAgent ?? ""
  if (/iPhone|iPod/i.test(ua)) return "ios"
  if (/Android/i.test(ua)) return "android"
  return "mas"
}
