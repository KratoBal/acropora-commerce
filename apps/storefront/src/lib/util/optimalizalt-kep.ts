import { getImageProps } from "next/image"

/**
 * A NEXT KEPOPTIMALIZALOJA CSAK A BOLT SAJAT KEPEIRE (T11-T12, commerce-audit-2026-12-16).
 *
 * A kezdolap es a kategoria-csempek kepei OS-bol vagy a Medusabol jonnek, sokszor a Medusa `/static/` cimerol, nyersen: a
 * `/hu/kategoriak` egy 279 KB-os JPG-t toltott egy 160 px-es csempebe. Az optimalizalo (`getImageProps`, mint a termeklapon)
 * `srcset`-et es `sizes`-t ad, de CSAK a `next.config.js` `remotePatterns`-eben engedett cimre: a Medusa hatter hosztja, a
 * `/static/` utvonal. Mas hosztu kep (az OS cikk-kepei, a YouTube bemutato-kepe) az optimalizalotol 400-at kapna, es a kep ures
 * maradna; ezert az valtozatlanul, nyersen megy. Ugyanaz a szabaly, mint a `tartalomKepekOptimalizalva`-ban es a
 * `markaKepCim`-ben.
 */
export function optimalizalhatoKepCim(
  src: string,
  hatter: string | undefined = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL,
): boolean {
  try {
    const kep = new URL(src)
    const sajat = new URL(hatter ?? "")
    return (
      kep.protocol === sajat.protocol &&
      kep.host === sajat.host &&
      kep.pathname.startsWith("/static/")
    )
  } catch {
    return false
  }
}

export type KepKeres = {
  src: string
  alt: string
  /** a kep belso merete az optimalizalonak (az arany szamit; a megjelenitett meretet a CSS adja) */
  width: number
  height: number
  /** a megjelenitett szelesseg torespontonkent, a racs oszlopszama szerint */
  sizes: string
  /**
   * A LAP LCP-KEPE (a kezdolap elso hero-kepe, T12): `loading="eager"` es `fetchpriority="high"`. A `getImageProps` a
   * `priority`-bol nem tesz `fetchpriority`-t (merve a termeklapon, `kep-blokk.tsx`), ezert kulon all.
   */
  elso?: boolean
}

/** Az `<img>` attributumai: optimalizalt, ha a cim engedett, kulonben a nyers cim ugyanazzal a betoltesi renddel. */
export function kepAttributumok(
  { src, alt, width, height, sizes, elso = false }: KepKeres,
  hatter: string | undefined = process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL,
): React.ImgHTMLAttributes<HTMLImageElement> {
  const rend = elso
    ? ({ loading: "eager", fetchPriority: "high" } as const)
    : ({ loading: "lazy" } as const)
  if (!optimalizalhatoKepCim(src, hatter)) return { src, alt, ...rend }
  const { props } = getImageProps({
    src,
    alt,
    width,
    height,
    sizes,
    priority: elso,
    fetchPriority: elso ? "high" : undefined,
  })
  return { ...props, ...rend }
}
