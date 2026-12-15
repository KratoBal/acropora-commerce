"use client"

import clsx from "clsx"
import React, { forwardRef } from "react"

import { useA2 } from "@modules/common/a2-context"
import { Button } from "@modules/common/components/ui"
import {
  BTN_COMPACT,
  BTN_DANGER,
  BTN_KIKAPCSOLT,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_TEXT,
} from "@modules/common/megjelenes"

/**
 * A GOMB-SZINTEK (Picasso SPEC, Gomb-szintek; a szint a SZEREPBOL jon): `primary` = az oldal egy fo muvelete (52 px), `compact` = a mellette allo, kartyan beluli urlap-kuldes (44 px, #c94f14), `secondary` = minden mas
 * valodi muvelet (korvonalas), `transparent` = kis visszafordithato mellekmuvelet (szoveges), `danger` = CSAK visszafordithatatlan es szamlazasi/jogi muvelet, megerositessel. A kapcsolo nelkul a `compact` es a `danger` a regi
 * `primary` gomb (a regi oldal nem ismerte oket).
 */
type A2Variant = "primary" | "compact" | "secondary" | "transparent" | "danger"

type A2ButtonProps = Omit<React.ComponentProps<typeof Button>, "variant"> & {
  variant?: A2Variant
}

/**
 * A KOZOS UI `Button` AZ A v2 MEGJELENESBEN. A `Button` (fekete/szurke, "Loading..." felirattal) szerver-komponensekbol is hivhato, ezert maga nem olvashatja a kapcsolot; ez a kliens-oldali burok
 * az A v2-ben a kozos gombokat adja (`BTN_PRIMARY`: az oldal egyetlen narancsa; `secondary`: korvonalas; `transparent`: halvany szoveges), a kapcsolo nelkul PONTOSAN a regi `Button`-t.
 * Toltes alatt a felirat marad (a regi "Loading..." angol szoveg helyett), mellette forgo jel.
 */
export const A2Button = forwardRef<HTMLButtonElement, A2ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size,
      isLoading,
      disabled,
      children,
      ...props
    },
    ref,
  ) => {
    const a2 = useA2()
    if (!a2)
      return (
        <Button
          ref={ref}
          className={className}
          variant={
            variant === "compact" || variant === "danger" ? "primary" : variant
          }
          size={size}
          isLoading={isLoading}
          disabled={disabled}
          {...props}
        >
          {children}
        </Button>
      )
    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        className={clsx(
          variant === "secondary"
            ? BTN_SECONDARY
            : variant === "transparent"
              ? BTN_TEXT
              : variant === "compact"
                ? BTN_COMPACT
                : variant === "danger"
                  ? BTN_DANGER
                  : BTN_PRIMARY,
          (variant === "primary" || variant === "compact") && BTN_KIKAPCSOLT,
          className,
        )}
        {...props}
      >
        {isLoading ? (
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
            data-testid="a2-gomb-forgo"
          />
        ) : null}
        {children}
      </button>
    )
  },
)
A2Button.displayName = "A2Button"
