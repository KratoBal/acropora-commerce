"use client"

import { Heading } from "@modules/common/components/ui"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { useActionState, useEffect } from "react"

import { authHibaFelirat } from "@lib/util/auth-hiba"
import { useLocale, useTranslate } from "@lib/i18n/use-translate"
import { addCustomerAddress, type CimMentesAllapot } from "@lib/data/customer"
import useToggleState from "@lib/hooks/use-toggle-state"
import { HttpTypes } from "@medusajs/types"
import CountrySelect from "@modules/checkout/components/country-select"
import { SubmitButton } from "@modules/checkout/components/submit-button"
import Input from "@modules/common/components/input"
import Modal from "@modules/common/components/modal"

import CimMezok from "../cim-mezok"

const AddAddress = ({
  region,
  addresses,
  profil,
}: {
  region: HttpTypes.StoreRegion
  addresses: HttpTypes.StoreCustomerAddress[]
  /** a fiok adatai: a nev es a telefonszam elore kitoltve (a vevo atirhatja; Balazs 2026-12-16 19:18) */
  profil?: {
    first_name?: string | null
    last_name?: string | null
    phone?: string | null
  }
}) => {
  const t = useTranslate()
  const locale = useLocale()
  const { state, open, close } = useToggleState(false)

  const [formState, formAction] = useActionState(addCustomerAddress, {
    success: false,
    error: null,
  } as CimMentesAllapot)
  // A failed save refills from the submitted values (React 19 resets the form).
  const beirt = formState.error ? formState.ertekek : undefined

  // A successful save closes the modal in the same commit that shows the new form state.
  useEffect(() => {
    if (formState.success) {
      close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formState])

  return (
    <>
      {/* Az "Új cím" gomb (257:85; mobilon a lista alatt, 257:267). */}
      <button
        type="button"
        className="fiok-gomb flex h-[46px] w-full items-center justify-center bg-acr-heritage font-acr-sans text-[13.5px] font-semibold text-acr-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:[outline-color:var(--acr-color-heritage)] small:h-[44px] small:w-[120px]"
        onClick={open}
        data-testid="add-address-button"
      >
        {t("account.addresses.newAddress")}
      </button>

      <Modal isOpen={state} close={close} data-testid="add-address-modal">
        <Modal.Title>
          <Heading className="mb-2">{t("account.addresses.addTitle")}</Heading>
        </Modal.Title>
        <form action={formAction}>
          <Modal.Body>
            <div className="flex flex-col gap-y-2">
              <CimMezok
                nev={beirt?.address_name}
                alapertelmezett={
                  beirt
                    ? beirt.is_default_shipping === "on"
                    : addresses.length === 0
                }
              />
              {/* a nevek sorrendje a nyelve: magyarul elol a vezeteknev (mint a penztarban); a mezok es a beküldes ugyanazok */}
              <div
                className="grid grid-cols-2 gap-x-2"
                data-testid="address-name-row"
                data-order={locale === "hu" ? "last-first" : "first-last"}
              >
                {(locale === "hu"
                  ? (["last_name", "first_name"] as const)
                  : (["first_name", "last_name"] as const)
                ).map((mezo) =>
                  mezo === "first_name" ? (
                    <Input
                      key={mezo}
                      label={t("account.addresses.firstName")}
                      name="first_name"
                      defaultValue={
                        beirt
                          ? beirt.first_name
                          : (profil?.first_name ?? undefined)
                      }
                      required
                      autoComplete="given-name"
                      data-testid="first-name-input"
                    />
                  ) : (
                    <Input
                      key={mezo}
                      label={t("account.addresses.lastName")}
                      name="last_name"
                      defaultValue={
                        beirt
                          ? beirt.last_name
                          : (profil?.last_name ?? undefined)
                      }
                      required
                      autoComplete="family-name"
                      data-testid="last-name-input"
                    />
                  ),
                )}
              </div>
              <Input
                label={t("account.addresses.company")}
                name="company"
                defaultValue={beirt?.company}
                autoComplete="organization"
                data-testid="company-input"
              />
              <Input
                label={t("account.addresses.address1")}
                name="address_1"
                defaultValue={beirt?.address_1}
                required
                autoComplete="address-line1"
                data-testid="address-1-input"
              />
              <Input
                label={t("account.addresses.address2")}
                name="address_2"
                defaultValue={beirt?.address_2}
                autoComplete="address-line2"
                data-testid="address-2-input"
              />
              <div className="grid grid-cols-[144px_1fr] gap-x-2">
                <Input
                  label={t("account.addresses.postalCode")}
                  name="postal_code"
                  defaultValue={beirt?.postal_code}
                  required
                  autoComplete="postal-code"
                  data-testid="postal-code-input"
                />
                <Input
                  label={t("account.addresses.city")}
                  name="city"
                  defaultValue={beirt?.city}
                  required
                  autoComplete="locality"
                  data-testid="city-input"
                />
              </div>
              <Input
                label={t("account.addresses.state")}
                name="province"
                defaultValue={beirt?.province}
                autoComplete="address-level1"
                data-testid="state-input"
              />
              <CountrySelect
                region={region}
                name="country_code"
                placeholder={t("account.addresses.country")}
                defaultValue={beirt?.country_code}
                required
                autoComplete="country"
                data-testid="country-select"
              />
              <Input
                label={t("account.addresses.phone")}
                name="phone"
                defaultValue={
                  beirt ? beirt.phone : (profil?.phone ?? undefined)
                }
                autoComplete="phone"
                data-testid="phone-input"
              />
            </div>
            {formState.error && (
              <div
                className="text-rose-500 text-small-regular py-2"
                data-testid="address-error"
              >
                {authHibaFelirat(formState.error, t)}
              </div>
            )}
          </Modal.Body>
          <Modal.Footer>
            <div className="flex gap-3 mt-6">
              <Button
                type="reset"
                variant="secondary"
                onClick={close}
                data-testid="cancel-button"
              >
                {t("account.addresses.cancel")}
              </Button>
              <SubmitButton data-testid="save-button">
                {t("account.addresses.save")}
              </SubmitButton>
            </div>
          </Modal.Footer>
        </form>
      </Modal>
    </>
  )
}

export default AddAddress
