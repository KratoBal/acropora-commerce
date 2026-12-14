import { Radio as RadioGroupOption } from "@headlessui/react"
import { clx } from "@modules/common/components/ui"
import React, { useContext, type JSX } from "react"

import { useA2 } from "@modules/common/a2-context"
import Radio from "@modules/common/components/radio"

import { isManual } from "@lib/constants"
import SkeletonCardDetails from "@modules/skeletons/components/skeleton-card-details"
import { STRIPE_FIZETESI_MEZO } from "@lib/util/stripe-megjelenes"
import { STRIPE_BIZALMI_SZOVEG } from "@lib/util/stripe-allapot"
import { useTranslate } from "@lib/i18n/use-translate"
import { PaymentElement } from "@stripe/react-stripe-js"
import PaymentTest from "../payment-test"
import { StripeContext } from "../payment-wrapper/stripe-wrapper"
import StripeLogo from "../stripe-logo"

type PaymentContainerProps = {
  paymentProviderId: string
  selectedPaymentOptionId: string | null
  disabled?: boolean
  paymentInfoMap: Record<string, { title: string; icon: JSX.Element }>
  /** A cim alatti sor (a keret szerint: "Kártya · Apple Pay · Google Pay"). */
  alcim?: string
  /** Amit ez a mod a vegosszeghez ad, a cim mellett ("+450 Ft"): az utanvet dija nem kosar-tetel (Balazs, 2026-12-14, 0a1b0ee6). */
  felar?: string
  /** A jobb oldali jel: a bankkartyanal a Stripe szovegjele, kulonben az ikon. */
  jel?: React.ReactNode
  children?: React.ReactNode
}

/**
 * EGY FIZETESI MOD KARTYAJA (a "Checkout Payment" keretek, desktop 209:3,
 * mobil 209:133): radio, cim, alcim, a kivalasztottnal heritage keret es a
 * "KIVÁLASZTVA" cimke, jobb oldalt a jel.
 */
const PaymentContainer: React.FC<PaymentContainerProps> = ({
  paymentProviderId,
  selectedPaymentOptionId,
  paymentInfoMap,
  disabled = false,
  alcim,
  felar,
  jel,
  children,
}) => {
  const t = useTranslate()
  const a2 = useA2()
  const isDevelopment = process.env.NODE_ENV === "development"
  const kivalasztva = selectedPaymentOptionId === paymentProviderId

  return (
    <RadioGroupOption
      key={paymentProviderId}
      value={paymentProviderId}
      disabled={disabled}
      className={clx(
        // A v2: lekerekitett sor, mezo-keret (3:1); kivalasztva 2 px tinta keret (a narancs csak a fo muvelet); a fokusz a 3 px gyuru
        a2
          ? "mb-3 flex cursor-pointer flex-col gap-y-2 rounded-[var(--r-btn)] bg-tk-surface px-4 py-4 outline-none focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:[outline-color:var(--focus)] small:px-5"
          : "mb-3 flex cursor-pointer flex-col gap-y-2 bg-acr-white px-4 py-4 small:px-5",
        a2
          ? kivalasztva
            ? "border-2 border-tk-ink"
            : "border border-tk-field hover:border-tk-field-hover"
          : kivalasztva
            ? "border-2 border-acr-heritage"
            : "border border-acr-line hover:border-acr-slate",
        { "cursor-not-allowed opacity-60": disabled },
      )}
      data-testid={`fizetesi-mod-${paymentProviderId}`}
    >
      <div className="flex items-center justify-between gap-x-3">
        <div className="flex min-w-0 items-center gap-x-3">
          <Radio checked={kivalasztva} />
          <div className="min-w-0">
            <p
              className={
                a2
                  ? "font-text text-body font-semibold text-tk-ink"
                  : "text-[15px] leading-[20px] text-acr-ink small:text-[16px]"
              }
            >
              {paymentInfoMap[paymentProviderId]?.title || paymentProviderId}
              {felar && (
                <span
                  className={
                    a2
                      ? "ml-2 font-num text-tk-muted"
                      : "ml-2 font-num text-acr-slate"
                  }
                  data-testid="fizetesi-mod-felar"
                >
                  {felar}
                </span>
              )}
            </p>
            {alcim && (
              <p
                className={
                  a2
                    ? "font-text text-small text-tk-muted"
                    : "text-[13px] leading-[18px] text-acr-slate"
                }
              >
                {alcim}
              </p>
            )}
          </div>
          {isManual(paymentProviderId) && isDevelopment && (
            <PaymentTest className="hidden small:block" />
          )}
        </div>
        <div className="flex shrink-0 items-center gap-x-3">
          {kivalasztva && (
            <span
              className={
                a2
                  ? "hidden rounded-[var(--r-pill)] bg-tk-ink px-2.5 py-0.5 font-text text-label text-white small:inline-block"
                  : "hidden bg-acr-heritage px-2 py-[3px] text-[10px] font-semibold uppercase tracking-[0.08em] text-acr-white small:inline-block"
              }
              data-testid="kivalasztva-cimke"
            >
              {t("checkoutPayment.selected")}
            </span>
          )}
          <span className="text-acr-ink">
            {jel ?? paymentInfoMap[paymentProviderId]?.icon}
          </span>
        </div>
      </div>
      {isManual(paymentProviderId) && isDevelopment && (
        <PaymentTest className="small:hidden text-[10px]" />
      )}
      {children}
    </RadioGroupOption>
  )
}

export default PaymentContainer

// A bizalmi mondat egy sima modulban el (a szerver-oldali fizetesi oldal is
// olvassa, es ez a fajl kliens-konyvtarakat huz be); innen tovabbadva.
export { STRIPE_BIZALMI_SZOVEG }

/**
 * A BANKKARTYAS MOD: a kartya, alatta KOZVETLENUL a Stripe mezo (a keret
 * sorrendje: bankkartya, mezo, utana a tobbi mod), a bizalmi mondattal es az
 * "Egy fizetés" sorral. A mezo a Stripe iframe-je: kartyaadatot a kirakat nem
 * lat. A walletet (Apple Pay, Google Pay) a Stripe maga jeleniti meg, ha az
 * eszkoz, a bongeszo, a domain es a fiok engedi (`STRIPE_FIZETESI_MEZO`).
 */
export const StripePaymentContainer = ({
  paymentProviderId,
  selectedPaymentOptionId,
  paymentInfoMap,
  disabled = false,
  setError,
  setPaymentComplete,
  egyFizetes,
  allapot,
  express,
}: Omit<PaymentContainerProps, "children" | "alcim" | "jel"> & {
  /** A gyors fizetes (Apple Pay / Google Pay) a mezo folott; csak a fizetesi oldalon. */
  express?: React.ReactNode
  setError: (error: string | null) => void
  setPaymentComplete: (complete: boolean) => void
  /** Az "Egy fizetés · …" sor szovege (a teljes fizetendo osszeggel). */
  egyFizetes?: string
  /** A mezo alatti allapot-panel (feldolgozas, elutasitas). */
  allapot?: React.ReactNode
}) => {
  const t = useTranslate()
  const stripeReady = useContext(StripeContext)
  const kivalasztva = selectedPaymentOptionId === paymentProviderId

  return (
    <>
      <PaymentContainer
        paymentProviderId={paymentProviderId}
        selectedPaymentOptionId={selectedPaymentOptionId}
        paymentInfoMap={paymentInfoMap}
        disabled={disabled}
        alcim={t("checkoutPayment.cardWallets")}
        jel={<StripeLogo className="h-[22px] w-auto small:h-[24px]" />}
      />
      {kivalasztva && (
        <div
          className="relative mb-3 border border-acr-line bg-acr-white px-3 py-4 small:px-4"
          data-testid="stripe-panel"
        >
          {stripeReady ? express : null}
          {stripeReady ? (
            <PaymentElement
              options={STRIPE_FIZETESI_MEZO}
              onChange={(e) => {
                setError(null)
                setPaymentComplete(e.complete)
              }}
              // Without a handler Stripe.js reports a failed mount as an
              // unhandled "payment Element loaderror" and the option renders
              // blank with no explanation. Surface it in the checkout's own
              // error slot instead.
              onLoadError={(e) => {
                setPaymentComplete(false)
                setError(e.error?.message ?? t("checkoutPayment.loadError"))
              }}
            />
          ) : (
            <SkeletonCardDetails />
          )}
          <p
            className="mt-3 text-[12px] leading-[17px] text-acr-slate"
            data-testid="stripe-bizalmi-szoveg"
          >
            {t("checkoutPayment.trust")}
          </p>
          {egyFizetes && (
            <p
              className="mt-1 text-[12px] leading-[17px] text-acr-slate"
              data-testid="egy-fizetes"
            >
              {egyFizetes}
            </p>
          )}
          {allapot}
        </div>
      )}
    </>
  )
}
