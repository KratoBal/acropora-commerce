"use client"

import { useCallback, useState, type ReactNode } from "react"

/** The natural width/height of the picture now shown; `undefined` until it has loaded. */
export const useKepArany = (url: string | null | undefined) => {
  const [mert, setMert] = useState<{ url: string; arany: number } | null>(null)
  const olvas = useCallback(
    (kep: HTMLImageElement | null) => {
      if (!url || !kep?.complete || !kep.naturalWidth || !kep.naturalHeight)
        return
      const arany = kep.naturalWidth / kep.naturalHeight
      setMert((most) =>
        most?.url === url && most.arany === arany ? most : { url, arany },
      )
    },
    [url],
  )
  return { arany: mert && mert.url === url ? mert.arany : undefined, olvas }
}

/**
 * WHAT STANDS IN THE PICTURE'S OWN TOP LEFT CORNER (acrobot 85267, 2026-12-28).
 *
 * The photo is `object-fit: contain` in a box of another shape, so the box's corner is not the picture's: the badge hung off its left edge on
 * the desktop and floated above it on the phone. This lays a box of the picture's shape over the same centre, and the badge sits in that.
 * Before the picture has loaded the shape is not known, and the box's corner is used.
 */
export const KepSarok = ({
  arany,
  children,
}: {
  arany: number | undefined
  children: ReactNode
}) => (
  <div
    className="pointer-events-none absolute inset-0 flex items-center justify-center"
    style={{ containerType: "size" }}
  >
    <div
      data-testid="kep-sarok"
      data-arany={arany}
      className="relative"
      style={
        arany
          ? {
              width: `min(100cqw, calc(100cqh * ${arany}))`,
              aspectRatio: String(arany),
            }
          : { width: "100%", height: "100%" }
      }
    >
      {children}
    </div>
  </div>
)
