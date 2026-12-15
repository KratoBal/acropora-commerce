"use client"

import { useParams } from "next/navigation"
import React from "react"

/**
 * A szuro-link: sima `<a>` az orszag-elotaggal (teljes betoltes). A szurt lista a `next.config` atirasan megy a dinamikus utra, es a kliensoldali navigacio a cim valtozasat nem tolti be megbizhatoan
 * (a `rendezes.tsx` es a szuro-linkek ugyanezert sima `<a>`-k).
 */
export default function TeljesBetoltesLink({
  children,
  href,
  ...props
}: {
  children?: React.ReactNode
  href: string
  className?: string
  [x: string]: unknown
}) {
  const { countryCode } = useParams()
  return (
    <a href={`/${countryCode}${href}`} {...props}>
      {children}
    </a>
  )
}
