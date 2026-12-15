"use client"

import * as navigation from "next/navigation"

/**
 * THE COUNTRY SEGMENT OF THE PAGE A CLIENT LINK SITS ON (K19 sweep, 2026-12-15). Inside the `[countryCode]` routes it is the route param. The ROOT not-found page (an address that matched no
 * route) has no route params, and its frame (header, menu, footer) rendered every link as `/undefined/...`: 112 of 117 links of the 404 page were broken. There the first path segment is used when it
 * is a real segment (`hu`, `en-hu`: two letters, optionally a language and a hyphen before them), otherwise the default `hu`.
 *
 * The path is read only when the route param is missing. `usePathname` is reached through the namespace and guarded: many component tests replace `next/navigation` with a mock that has only
 * `useParams`, and a missing export on such a mock throws on access; in the app the export always exists and the guard changes nothing.
 */
const SEGMENT = /^([a-z]{2}-)?[a-z]{2}$/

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
  return SEGMENT.test(first) ? first : "hu"
}
