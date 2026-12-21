import { useLocale, useTranslate } from "@lib/i18n/use-translate"
import { useA2 } from "@modules/common/a2-context"
import { HttpTypes } from "@medusajs/types"
import { mapKeys } from "lodash"
import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import AddressSelect from "../address-select"
import { ADOSZAM_MEZO, CEGES_MEZO } from "@lib/util/penztar-adoszam"
import { useCegKereses } from "@lib/hooks/use-ceg-kereses"
import { felulirhato, type CegTalalat } from "@lib/util/ceg-adat"
import { PenztarMezo, PenztarOrszag } from "../penztar-mezo"

/** A mar megadott adoszam: a kosar szamlazasi (vagy szallitasi) cimen, vagy a fiok alapertelmezett szamlazasi cimen. */
export const elotoltottAdoszam = (
  cart: HttpTypes.StoreCart | null,
  customer: HttpTypes.StoreCustomer | null,
): string => {
  const ertek = (
    cim?: { metadata?: Record<string, unknown> | null } | null,
  ) => {
    const adoszam = cim?.metadata?.tax_id
    return typeof adoszam === "string" ? adoszam : ""
  }
  return (
    ertek(cart?.billing_address) ||
    ertek(cart?.shipping_address) ||
    ertek(customer?.addresses?.find((a) => a.is_default_billing))
  )
}

const ShippingAddress = ({
  customer,
  cart,
  checked,
  onChange,
  ceges,
  onCegesChange,
  digitalis = false,
  onCegAdat,
}: {
  customer: HttpTypes.StoreCustomer | null
  cart: HttpTypes.StoreCart | null
  checked: boolean
  onChange: () => void
  /** Ceges vasarlas (c977aed2): a szamlat cegre kerik, adoszam kell. */
  ceges: boolean
  onCegesChange: () => void
  /** Csak ajandekkartya (fc2b3d19, S4): ez a cim a szamlazasi cim, a "megegyezik" pipa helyett rejtett mezo all. */
  digitalis?: boolean
  /** Az adoszambol a NAV-ban talalt ceg (acrobot 75504): a kulon szamlazasi cim urlapja is ebbol tolt. */
  onCegAdat?: (talalat: CegTalalat) => void
}) => {
  const t = useTranslate()
  const a2 = useA2()
  const locale = useLocale()
  const pipaId = useId()
  const cegesPipaId = useId()
  const [formData, setFormData] = useState<Record<string, string>>({
    // a kosaron meg nincs nev: a belepett vevo a fiok adataival elotoltve indul (a vevo atirhatja; Balazs 2026-12-16 19:18)
    "shipping_address.first_name":
      cart?.shipping_address?.first_name || customer?.first_name || "",
    "shipping_address.last_name":
      cart?.shipping_address?.last_name || customer?.last_name || "",
    "shipping_address.address_1": cart?.shipping_address?.address_1 || "",
    "shipping_address.company": cart?.shipping_address?.company || "",
    "shipping_address.postal_code": cart?.shipping_address?.postal_code || "",
    "shipping_address.city": cart?.shipping_address?.city || "",
    "shipping_address.country_code": cart?.shipping_address?.country_code || "",
    "shipping_address.province": cart?.shipping_address?.province || "",
    "shipping_address.phone":
      cart?.shipping_address?.phone || customer?.phone || "",
    email: cart?.email || "",
    // a kosaron mar megadott adoszam, vagy a fiok alapertelmezett szamlazasi cimen mentett
    tax_id: elotoltottAdoszam(cart, customer),
  })

  // AZ ADOSZAMBOL KITOLTES (acrobot 75504): a cegnev az uresre vagy a MI korabbi kitoltesunkre kerul, a vevo kezzel irt cegnevehez nem nyulunk; a szekhely cime a KULON szamlazasi cim urlapjat tolti (a szallitasi
  // cim a csomag uti celja, azt nem irjuk felul)
  const aktualisUrlap = useRef(formData)
  useEffect(() => {
    aktualisUrlap.current = formData
  })
  const kitoltottCegnev = useRef<string | undefined>(undefined)
  const [cegKitoltve, setCegKitoltve] = useState(false)
  useCegKereses(formData.tax_id ?? "", ceges, (talalat) => {
    if (
      felulirhato(
        aktualisUrlap.current["shipping_address.company"],
        kitoltottCegnev.current,
      )
    ) {
      kitoltottCegnev.current = talalat.nev
      setFormData((elozo) => ({
        ...elozo,
        "shipping_address.company": talalat.nev,
      }))
    }
    setCegKitoltve(true)
    onCegAdat?.(talalat)
  })

  const countriesInRegion = useMemo(
    () => cart?.region?.countries?.map((c) => c.iso_2),
    [cart?.region],
  )

  // check if customer has saved addresses that are in the current region
  const addressesInRegion = useMemo(
    () =>
      customer?.addresses.filter(
        (a) => a.country_code && countriesInRegion?.includes(a.country_code),
      ),
    [customer?.addresses, countriesInRegion],
  )

  // `megtartNev`: a kosar cime (a Medusa a kosarra mar a letrehozaskor rak egy cimet, csak orszaggal) NEM torli a fiok adataival elotoltott nevet es telefont;
  // a vevo altal valasztott mentett cim igen (az az o kifejezett valasztasa, az ures nev is)
  const setFormAddress = (
    address?: HttpTypes.StoreCartAddress,
    email?: string,
    megtartNev = false,
  ) => {
    if (address) {
      setFormData((prevState: Record<string, string>) => ({
        ...prevState,
        "shipping_address.first_name":
          address?.first_name ||
          (megtartNev ? prevState["shipping_address.first_name"] : "") ||
          "",
        "shipping_address.last_name":
          address?.last_name ||
          (megtartNev ? prevState["shipping_address.last_name"] : "") ||
          "",
        "shipping_address.address_1": address?.address_1 || "",
        "shipping_address.company": address?.company || "",
        "shipping_address.postal_code": address?.postal_code || "",
        "shipping_address.city": address?.city || "",
        "shipping_address.country_code": address?.country_code || "",
        "shipping_address.province": address?.province || "",
        "shipping_address.phone":
          address?.phone ||
          (megtartNev ? prevState["shipping_address.phone"] : "") ||
          "",
      }))
    }

    if (email) {
      setFormData((prevState: Record<string, string>) => ({
        ...prevState,
        email: email,
      }))
    }
  }

  useEffect(() => {
    // Ensure cart is not null and has a shipping_address before setting form data
    if (cart && cart.shipping_address) {
      setFormAddress(cart?.shipping_address, cart?.email, true)
    }

    if (cart && !cart.email && customer?.email) {
      setFormAddress(undefined, customer.email)
    }
  }, [cart]) // Add cart as a dependency

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLInputElement | HTMLSelectElement
    >,
  ) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  return (
    <>
      {customer && (addressesInRegion?.length || 0) > 0 && (
        <div className="mb-6 flex flex-col gap-y-4 border border-acr-line bg-acr-mist p-5">
          <p className="text-[14px] leading-[22px] text-acr-ink">
            {customer.first_name
              ? t("checkoutPage.savedAddressNamed", {
                  name: customer.first_name,
                })
              : t("checkoutPage.savedAddress")}
          </p>
          <AddressSelect
            addresses={customer.addresses}
            addressInput={
              mapKeys(formData, (_, key) =>
                key.replace("shipping_address.", ""),
              ) as unknown as HttpTypes.StoreCartAddress
            }
            onSelect={setFormAddress}
          />
        </div>
      )}
      {a2 && (
        <p
          className="mb-4 font-text text-body text-tk-muted"
          data-testid="kotelezo-megjegyzes"
        >
          {t("checkoutPage.requiredNote")}
        </p>
      )}
      <div className="grid grid-cols-1 gap-4 small:grid-cols-2">
        {/* a nevek sorrendje a nyelvé: magyarul előbb a vezetéknév (a mezők nevei és a beküldés ugyanazok) */}
        {locale === "hu" ? (
          <>
            <PenztarMezo
              label={t("checkoutPage.lastName")}
              name="shipping_address.last_name"
              autoComplete="family-name"
              value={formData["shipping_address.last_name"]}
              onChange={handleChange}
              required
              data-testid="shipping-last-name-input"
            />
            <PenztarMezo
              label={t("checkoutPage.firstName")}
              name="shipping_address.first_name"
              autoComplete="given-name"
              value={formData["shipping_address.first_name"]}
              onChange={handleChange}
              required
              data-testid="shipping-first-name-input"
            />
          </>
        ) : (
          <>
            <PenztarMezo
              label={t("checkoutPage.firstName")}
              name="shipping_address.first_name"
              autoComplete="given-name"
              value={formData["shipping_address.first_name"]}
              onChange={handleChange}
              required
              data-testid="shipping-first-name-input"
            />
            <PenztarMezo
              label={t("checkoutPage.lastName")}
              name="shipping_address.last_name"
              autoComplete="family-name"
              value={formData["shipping_address.last_name"]}
              onChange={handleChange}
              required
              data-testid="shipping-last-name-input"
            />
          </>
        )}
        <PenztarMezo
          label={t("checkoutPage.address")}
          name="shipping_address.address_1"
          autoComplete="address-line1"
          value={formData["shipping_address.address_1"]}
          onChange={handleChange}
          required
          data-testid="shipping-address-input"
        />
        <PenztarMezo
          label={t("checkoutPage.company")}
          name="shipping_address.company"
          value={formData["shipping_address.company"]}
          onChange={handleChange}
          autoComplete="organization"
          required={ceges && checked}
          data-testid="shipping-company-input"
        />
        <PenztarMezo
          label={t("checkoutPage.postalCode")}
          name="shipping_address.postal_code"
          autoComplete="postal-code"
          value={formData["shipping_address.postal_code"]}
          onChange={handleChange}
          required
          data-testid="shipping-postal-code-input"
        />
        <PenztarMezo
          label={t("checkoutPage.city")}
          name="shipping_address.city"
          autoComplete="address-level2"
          value={formData["shipping_address.city"]}
          onChange={handleChange}
          required
          data-testid="shipping-city-input"
        />
        <PenztarOrszag
          name="shipping_address.country_code"
          autoComplete="country"
          region={cart?.region}
          value={formData["shipping_address.country_code"]}
          onChange={handleChange}
          required
          data-testid="shipping-country-select"
        />
        <PenztarMezo
          label={t("checkoutPage.province")}
          name="shipping_address.province"
          autoComplete="address-level1"
          value={formData["shipping_address.province"]}
          onChange={handleChange}
          data-testid="shipping-province-input"
        />
      </div>
      <div className="mt-6">
        <label
          htmlFor={cegesPipaId}
          className={
            a2
              ? "flex min-h-[var(--touch)] items-center gap-3 font-text text-body text-tk-ink"
              : "flex min-h-[var(--touch)] items-center gap-3 text-[14px] leading-[22px] text-acr-ink"
          }
        >
          <input
            id={cegesPipaId}
            type="checkbox"
            name={CEGES_MEZO}
            checked={ceges}
            onChange={onCegesChange}
            className={
              a2
                ? "h-6 w-6 shrink-0 accent-[var(--ink)]"
                : "h-[18px] w-[18px] shrink-0 accent-[var(--acr-color-navy)]"
            }
            data-testid="ceges-vasarlas-pipa"
          />
          {t("checkoutPage.companyPurchase")}
        </label>
        {ceges && (
          <div className="mt-4 grid grid-cols-1 gap-4 small:grid-cols-2">
            <p className="text-[14px] leading-[22px] text-acr-slate small:col-span-2">
              {t("checkoutPage.companyPurchaseLead")}
            </p>
            <PenztarMezo
              label={t("checkoutPage.taxId")}
              name={ADOSZAM_MEZO}
              value={formData.tax_id}
              onChange={handleChange}
              required
              inputMode="numeric"
              autoComplete="off"
              pattern="\d{8}[\s\-]*[1-5][\s\-]*\d{2}"
              title={t("checkoutPage.taxIdInvalid")}
              data-testid="adoszam-mezo"
            />
            <p className="self-end pb-3 text-[12px] leading-[16px] text-acr-slate">
              {t("checkoutPage.taxIdHint")}
            </p>
            {cegKitoltve ? (
              <p
                role="status"
                className="text-[13px] leading-[19px] text-acr-slate small:col-span-2"
                data-testid="ceg-kitoltve"
              >
                {t("checkoutPage.companyFilled")}
              </p>
            ) : null}
          </div>
        )}
      </div>
      {digitalis ? (
        <input type="hidden" name="same_as_billing" value="on" />
      ) : (
        <div className="my-6">
          <label
            htmlFor={pipaId}
            className={
              a2
                ? "flex min-h-[var(--touch)] items-center gap-3 font-text text-body text-tk-ink"
                : "flex min-h-[var(--touch)] items-center gap-3 text-[14px] leading-[22px] text-acr-ink"
            }
          >
            <input
              id={pipaId}
              type="checkbox"
              name="same_as_billing"
              checked={checked}
              onChange={onChange}
              className={
                a2
                  ? "h-6 w-6 shrink-0 accent-[var(--ink)]"
                  : "h-[18px] w-[18px] shrink-0 accent-[var(--acr-color-navy)]"
              }
              data-testid="billing-address-checkbox"
            />
            {t("checkoutPage.sameAsBilling")}
          </label>
        </div>
      )}
      <div className="mb-4 grid grid-cols-1 gap-4 small:grid-cols-2">
        <PenztarMezo
          label={t("checkoutPage.email")}
          name="email"
          type="email"
          title={t("checkoutPage.emailInvalid")}
          autoComplete="email"
          value={formData.email}
          onChange={handleChange}
          required
          data-testid="shipping-email-input"
        />
        <PenztarMezo
          label={t("checkoutPage.phone")}
          name="shipping_address.phone"
          autoComplete="tel"
          value={formData["shipping_address.phone"]}
          onChange={handleChange}
          data-testid="shipping-phone-input"
        />
      </div>
    </>
  )
}

export default ShippingAddress
