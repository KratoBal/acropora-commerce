"use client"

import clsx from "clsx"
import React, { forwardRef } from "react"

import { useA2 } from "@modules/common/a2-context"
import { Button } from "@modules/common/components/ui"
import {
  BTN_KIKAPCSOLT,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BTN_TEXT,
} from "@modules/common/megjelenes"

type A2ButtonProps = React.ComponentProps<typeof Button>

/**
 * A KOZOS UI `Button` AZ A v2 MEGJELENESBEN. A `Button` (fekete/szurke, "Loading..." felirattal) szerver-komponensekbol is hivhato, ezert maga nem olvashatja a kapcsolot; ez a kliens-oldali burok
 * az A v2-ben a kozos gombokat adja (`BTN_PRIMARY`: az oldal egyetlen narancsa; `secondary`: korvonalas; `transparent`: halvany szoveges), a kapcsolo nelkul PONTOSAN a regi `Button`-t.
 * Toltes alatt a felirat marad (a regi "Loading..." angol szoveg helyett), mellette forgo jel.
 */
export const A2Button = forwardRef<HTMLButtonElement, A2ButtonProps>(
  (
    { className, variant = "primary", isLoading, disabled, children, ...props },
    ref,
  ) => {
    const a2 = useA2()
    if (!a2)
      return (
        <Button
          ref={ref}
          className={className}
          variant={variant}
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
              : BTN_PRIMARY,
          variant === "primary" && BTN_KIKAPCSOLT,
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
