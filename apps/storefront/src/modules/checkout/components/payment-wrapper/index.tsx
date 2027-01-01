"use client"

import { loadStripe } from "@stripe/stripe-js"
import React from "react"
import StripeWrapper, { StripeHalasztott } from "./stripe-wrapper"
import { stripeEgyseg } from "@lib/util/stripe-egyseg"
import { HttpTypes } from "@medusajs/types"
import { isStripeLike } from "@lib/constants"
import { STRIPE_PUBLIKUS_KULCS } from "@lib/util/stripe-kulcs"

type PaymentWrapperProps = {
  cart: HttpTypes.StoreCart
  /** Vegyes kosár, és a háttér kínálja a Stripe-ot: halasztott kártyamező. */
  vegyesStripe?: boolean
  /**
   * A FIZETESI OLDALON MINDEN KARTYAS KOSAR HALASZTOTT (acrobot 26333, A ut):
   * a mezo intent nelkul all, az intent a kattintaskor keszul (`stripe-start`),
   * az ASZF-rekord utan. Egy korabbi, fuggo Stripe-munkamenet ilyenkor sem
   * ad titkot a mezonek: a megerosites az uj titokkal megy.
   */
  mindigHalasztott?: boolean
  /** A kártya minimuma forintban, a háttértől (`/store/payment-options`). */
  kartyaMinimum?: number
  children: React.ReactNode
}

const stripeKey = STRIPE_PUBLIKUS_KULCS || undefined

const medusaAccountId = process.env.NEXT_PUBLIC_MEDUSA_PAYMENTS_ACCOUNT_ID
/**
 * A STRIPE FEJLESZTOI ESZKOZKERETE KI (K19, mobil pénztár, 2026-12-17): teszt kulccsal a Stripe.js egy fix pozíciójú „stripe ›” jelvényt rak ki
 * (iframe, z-index 99999) a jobb alsó sarokba, és 390 px-en ez a „Megrendelem” sáv felét takarta (a gomb közepére kattintva az iframe kapja az
 * érintést: mért, a teszt kirakaton). Éles kulccsal nincs ilyen keret, a vevő nem látja; a tesztelő igen. A kapcsoló a Stripe.js hivatalos beállítása
 * (`developerTools.assistant`), a fizetés működésén nem változtat.
 */
export const STRIPE_BETOLTES_BEALLITAS = {
  developerTools: { assistant: { enabled: false } },
} as const
/** A Stripe.js egyszer toltodik be; a „Rendelés fizetése” oldal is ezt hasznalja. */
export const stripePromise = stripeKey
  ? loadStripe(stripeKey, {
      ...STRIPE_BETOLTES_BEALLITAS,
      ...(medusaAccountId ? { stripeAccount: medusaAccountId } : {}),
    })
  : null

const PaymentWrapper: React.FC<PaymentWrapperProps> = ({
  cart,
  vegyesStripe,
  mindigHalasztott,
  kartyaMinimum,
  children,
}) => {
  const paymentSession = cart.payment_collection?.payment_sessions?.find(
    (s) => s.status === "pending",
  )

  if (mindigHalasztott && stripePromise) {
    return (
      <StripeHalasztott
        osszeg={stripeEgyseg(Number(cart.total ?? 0), cart.currency_code)}
        penznem={cart.currency_code}
        legkisebb={
          kartyaMinimum
            ? stripeEgyseg(kartyaMinimum, cart.currency_code)
            : undefined
        }
        stripePromise={stripePromise}
      >
        {children}
      </StripeHalasztott>
    )
  }

  if (
    isStripeLike(paymentSession?.provider_id) &&
    paymentSession &&
    stripePromise
  ) {
    return (
      <StripeWrapper
        paymentSession={paymentSession}
        stripeKey={stripeKey}
        stripePromise={stripePromise}
      >
        {children}
      </StripeWrapper>
    )
  }

  /*
    VEGYES KOSÁR: HALASZTOTT KÁRTYAMEZŐ (Balázs 2026-10-01, 1-es út). A vevő
    a leadásig egy kosarat lát; a kosár bontása és a két
    rendelés közös PaymentIntentje csak a leadáskor készül (`stripe-start`),
    és a kártya azon erősítődik meg. A mező ezért intent nélkül áll, az
    intenttel egyező beállítással: a kosár összege, csak kártya, kézi levonás.
  */
  if (vegyesStripe && stripePromise) {
    return (
      <StripeHalasztott
        osszeg={stripeEgyseg(Number(cart.total ?? 0), cart.currency_code)}
        penznem={cart.currency_code}
        legkisebb={
          kartyaMinimum
            ? stripeEgyseg(kartyaMinimum, cart.currency_code)
            : undefined
        }
        stripePromise={stripePromise}
      >
        {children}
      </StripeHalasztott>
    )
  }

  return <div>{children}</div>
}

export default PaymentWrapper
