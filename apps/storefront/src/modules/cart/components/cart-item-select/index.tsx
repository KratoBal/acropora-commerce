"use client"

import { SelectHTMLAttributes, forwardRef } from "react"

import ChevronDown from "@modules/common/icons/chevron-down"

/**
 * A MENNYISÉG-VÁLASZTÓ A KOSÁRSORBAN: natív `select`, a kategórialap
 * keretével. Minden tulajdonság (`value`, `onChange`, `data-testid`,
 * `aria-label`) a `select` elemre kerül, mert a tesztek és a böngésző is azt
 * éri el.
 */
const CartItemSelect = forwardRef<
  HTMLSelectElement,
  Omit<SelectHTMLAttributes<HTMLSelectElement>, "size">
>(({ className, children, ...props }, ref) => (
  <div className="relative flex w-[76px] items-center">
    <select
      ref={ref}
      {...props}
      className={
        "h-[var(--touch)] w-full cursor-pointer appearance-none rounded-[var(--r-btn)] border-[1.5px] border-tk-line bg-white pl-3 pr-8 font-num text-body font-semibold text-tk-ink outline-none transition-colors duration-[var(--dur-fast)] hover:border-tk-muted focus-visible:border-tk-ink " +
        (className ?? "")
      }
    >
      {children}
    </select>
    <span className="pointer-events-none absolute right-2 flex text-acr-slate">
      <ChevronDown />
    </span>
  </div>
))
CartItemSelect.displayName = "CartItemSelect"

export default CartItemSelect
