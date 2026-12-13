import type { CSSProperties, ReactNode } from "react"

import { kulsoCsatornaCim } from "@lib/util/kulso-link"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

type Props = {
  href: string
  className?: string
  style?: CSSProperties
  children: ReactNode
  "data-testid"?: string
}

/**
 * THE LINK OF A HOMEPAGE SLIDE (card e9517f61): a shop path goes through the country-prefixing link as ever; an address on the shop's own YouTube or Facebook
 * channel (`lib/util/kulso-link.ts`) is a plain external anchor in a new tab with `rel="noopener noreferrer"`. Anything else that is not a shop path is
 * NOT drawn as an external link: it falls to the shop link, which prefixes it and so cannot leave the shop.
 */
export default function DiaLink({
  href,
  className,
  style,
  children,
  "data-testid": testId,
}: Props) {
  const kulso = kulsoCsatornaCim(href)
  if (kulso) {
    return (
      <a
        href={kulso}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        style={style}
        data-testid={testId}
      >
        {children}
      </a>
    )
  }
  return (
    <LocalizedClientLink
      href={href}
      className={className}
      style={style}
      data-testid={testId}
    >
      {children}
    </LocalizedClientLink>
  )
}
