"use client"

import Link, { useLinkStatus } from "next/link"
import React, { useEffect, useRef, useState } from "react"

import { ujDokumentumKell } from "@lib/util/kulso-szkript"
import { teljesNavigacio } from "@lib/util/teljes-navigacio"

import { navigacioKezdodik } from "../navigacios-jelzo/allapot"

/**
 * A LINK THAT ASKS FOR ITS PAGE ONLY WHEN SOMEONE IS ABOUT TO OPEN IT (card bcc3abed).
 *
 * Next's own link asks for the page as soon as the link scrolls into view. Our pages are made on the first request after a price or
 * stock change, so one visitor who only looked at a category page had 28 other pages made (measured 2026-12-23), and the visitors
 * queued behind that work. Here the request goes out when the pointer rests on the link, a finger is on it, or it has the keyboard's
 * focus. `prefetch={false}` alone is not enough: it switches off the request on hover too (next/link 16.4).
 *
 * THE SHORT WAIT tells an intent from a passing pointer or a scroll that began on a card: leaving the link, or moving the finger,
 * cancels it. A tap or click does not need it, the navigation itself asks for the page.
 */
export const SZANDEK_KESLELTETES_MS = 80

type Props = React.ComponentProps<typeof Link>

const SzandekLink = ({
  children,
  onMouseEnter,
  onMouseLeave,
  onTouchStart,
  onTouchMove,
  onTouchCancel,
  onFocus,
  onBlur,
  onClick,
  ...props
}: Props) => {
  const [szandek, setSzandek] = useState(false)
  const idozito = useRef<ReturnType<typeof setTimeout> | null>(null)

  const megse = () => {
    if (idozito.current) clearTimeout(idozito.current)
    idozito.current = null
  }
  const indul = () => {
    if (szandek || idozito.current) return
    idozito.current = setTimeout(() => {
      idozito.current = null
      setSzandek(true)
    }, SZANDEK_KESLELTETES_MS)
  }
  useEffect(
    () => () => {
      if (idozito.current) clearTimeout(idozito.current)
    },
    [],
  )

  return (
    <Link
      // `null` is Next's default: the link is in view by then, so switching to it sends the request
      prefetch={szandek ? null : false}
      {...props}
      onMouseEnter={(e) => {
        indul()
        onMouseEnter?.(e)
      }}
      onClick={(e) => {
        // the click asks for the page itself; the pending request would ask for it a second time
        megse()
        onClick?.(e)
        // a page no outside script may run on opens in a new document when one already runs in this one (`kulso-szkript.ts`)
        const { href, target } = e.currentTarget
        if (
          !e.defaultPrevented &&
          e.button === 0 &&
          !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) &&
          (!target || target === "_self") &&
          ujDokumentumKell(new URL(href, window.location.href).pathname)
        ) {
          e.preventDefault()
          teljesNavigacio(href)
        }
      }}
      onMouseLeave={(e) => {
        megse()
        onMouseLeave?.(e)
      }}
      onTouchStart={(e) => {
        indul()
        onTouchStart?.(e)
      }}
      onTouchMove={(e) => {
        megse()
        onTouchMove?.(e)
      }}
      onTouchCancel={(e) => {
        megse()
        onTouchCancel?.(e)
      }}
      onFocus={(e) => {
        indul()
        onFocus?.(e)
      }}
      onBlur={(e) => {
        megse()
        onBlur?.(e)
      }}
    >
      {children}
      <LinkFolyamat />
    </Link>
  )
}

/**
 * WHILE THE CLICKED LINK'S PAGE IS ON ITS WAY: a hidden mark inside the link (`globals.css` dims the link that holds it) and the bar on
 * top of the page. Nothing is rendered otherwise, so no layout or `:last-child` rule sees it.
 */
const LinkFolyamat = () => {
  const { pending } = useLinkStatus()
  useEffect(() => (pending ? navigacioKezdodik() : undefined), [pending])
  return pending ? <span hidden data-link-folyamatban="" /> : null
}

export default SzandekLink
