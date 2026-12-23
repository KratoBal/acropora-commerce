"use client"

import { useCountrySegment } from "@lib/i18n/use-country-segment"
import React from "react"

import SzandekLink from "../szandek-link"

/**
 * Use this component to create a Next.js `<Link />` that persists the current country code in the url,
 * without having to explicitly pass it as a prop. The target page is asked for on intent, not on sight (`szandek-link`).
 */
const LocalizedClientLink = ({
  children,
  href,
  ...props
}: {
  children?: React.ReactNode
  href: string
  className?: string
  onClick?: () => void
  passHref?: true
  [x: string]: unknown
}) => {
  const countryCode = useCountrySegment()

  return (
    <SzandekLink href={`/${countryCode}${href}`} {...props}>
      {children}
    </SzandekLink>
  )
}

export default LocalizedClientLink
