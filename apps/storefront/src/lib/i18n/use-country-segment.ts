"use client"

import * as navigation from "next/navigation"

import { DEFAULT_LOCALE, segmentFor } from "./locale"

/**
 * THE COUNTRY SEGMENT OF THE PAGE A CLIENT LINK SITS ON (K19 sweep, 2026-12-15). Inside the `[countryCode]` routes it is the route param. The ROOT not-found page (an address that matched no
 * route) has no route params, and its frame (header, menu, footer) rendered every link as `/undefined/...`: 112 of 117 links of the 404 page were broken. There the first path segment is used when it
 * is one of the shop's real segments (`hu`, `en-hu`), otherwise the default `hu`.
 *
 * The path is read only when the route param is missing. `usePathname` is reached through the namespace and guarded: many component tests replace `next/navigation` with a mock that has only
 * `useParams`, and a missing export on such a mock throws on access; in the app the export always exists and the guard changes nothing.
 */
const DEFAULT_REGION = (
  process.env.NEXT_PUBLIC_DEFAULT_REGION || "hu"
).toLowerCase()

/** The segments the shop really serves: the default region in the default language and in English (`hu`, `en-hu`), not "any two letters" (barracuda on #1099). */
const REAL_SEGMENTS: readonly string[] = [
  segmentFor(DEFAULT_REGION, DEFAULT_LOCALE),
  segmentFor(DEFAULT_REGION, "en"),
]

const usePathnameSafe = (): string => {
  try {
    return navigation.usePathname() ?? ""
  } catch {
    return ""
  }
}

export const useCountrySegment = (): string => {
  const params = navigation.useParams()
  const pathname = usePathnameSafe()
  if (typeof params?.countryCode === "string" && params.countryCode)
    return params.countryCode
  const first = pathname.split("/")[1]?.toLowerCase() ?? ""
  return REAL_SEGMENTS.includes(first) ? first : REAL_SEGMENTS[0]!
}
