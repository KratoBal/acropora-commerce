import { forwardRef, useImperativeHandle, useMemo, useRef } from "react"

import NativeSelect, {
  NativeSelectProps,
} from "@modules/common/components/native-select"
import { HttpTypes } from "@medusajs/types"

import { useLocale } from "@lib/i18n/use-translate"
import { orszagNev } from "@lib/util/penztar-cim"

const CountrySelect = forwardRef<
  HTMLSelectElement,
  NativeSelectProps & {
    region?: HttpTypes.StoreRegion
  }
>(({ placeholder = "Ország", region, defaultValue, ...props }, ref) => {
  const innerRef = useRef<HTMLSelectElement>(null)
  // az ország neve az oldal nyelvén (Balázs 2026-12-16 19:18: "Magyarország", ne "Hungary"): a régió rekordja egy nyelvű
  const locale = useLocale()

  useImperativeHandle<HTMLSelectElement | null, HTMLSelectElement | null>(
    ref,
    () => innerRef.current,
  )

  const countryOptions = useMemo(() => {
    if (!region) {
      return []
    }

    return region.countries?.map((country) => ({
      value: country.iso_2,
      label: orszagNev(country.iso_2, locale) || (country.display_name ?? ""),
    }))
  }, [region, locale])

  return (
    <NativeSelect
      ref={innerRef}
      placeholder={placeholder}
      defaultValue={defaultValue}
      // a mezo neve a felolvasonak (axe `select-name` kritikus, FE-9): a hivo
      // adhat sajatot, kulonben a helykitolto, ami a lathato elso sor
      aria-label={props["aria-label"] ?? placeholder}
      {...props}
    >
      {countryOptions?.map(({ value, label }, index) => (
        <option key={index} value={value}>
          {label}
        </option>
      ))}
    </NativeSelect>
  )
})

CountrySelect.displayName = "CountrySelect"

export default CountrySelect
