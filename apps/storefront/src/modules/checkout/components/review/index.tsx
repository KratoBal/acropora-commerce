"use client"

import { useA2 } from "@modules/common/a2-context"
import { KARTYA } from "@modules/common/megjelenes"
import { lepesCim } from "@lib/util/lepes-cim"
import { useTranslate } from "@lib/i18n/use-translate"
import { ajandekkartyavalFizetve } from "@lib/util/ajandekkartya"
import { szallitasKesz } from "@lib/util/ajandekkartya-vasarlas"
import { clx } from "@modules/common/components/ui"

import { AszfMondat } from "../aszf-elfogadas"
import PaymentButton from "../payment-button"
import { useSearchParams } from "next/navigation"
import { HttpTypes } from "@medusajs/types"
import type { FizetesiSzerepValasz } from "@lib/data/payment"

const Review = ({
  cart,
  fizetesiSzerep,
  ertesites,
}: {
  cart: HttpTypes.StoreCart
  /** Amivel a kosar fizet, a hatter szavaval. Lasd a gomb propjanak fejlecet. */
  fizetesiSzerep?: FizetesiSzerepValasz
  /**
   * A KÉT RENDELÉS SÁVJA A TÉNYLEGES LEADÁS GOMBJA FÖLÖTT (acrobot 40266, P4-2):
   * az ellenőrzés lépésben áll a megrendelés gomb, tehát a sáv itt is kell.
   */
  ertesites?: React.ReactNode
}) => {
  const t = useTranslate()
  const a2 = useA2()
  const searchParams = useSearchParams()

  const isOpen = searchParams.get("step") === "review"

  // a kártya mindent fizet: nincs fizetési lépés (495c0007; a starter `gift_cards` mezője a Medusa 2-ben nincs)
  const paidByGiftcard = ajandekkartyavalFizetve(cart)

  const previousStepsCompleted =
    cart.shipping_address &&
    szallitasKesz(cart) &&
    (cart.payment_collection || paidByGiftcard)

  return (
    <section
      className={
        a2
          ? `${KARTYA} p-4 small:p-6`
          : "border border-acr-line bg-acr-white px-4 py-5 small:px-6 small:py-6"
      }
    >
      <div className="mb-4 flex flex-row items-center justify-between">
        <h2
          {...lepesCim("review")}
          className={clx(
            a2
              ? "flex flex-row items-center gap-x-2 font-text text-h2 text-tk-ink"
              : "flex flex-row items-center gap-x-2 text-[22px] font-normal leading-[28px] text-acr-ink small:text-[26px] small:leading-[32px]",
            {
              "pointer-events-none select-none opacity-50": !isOpen,
            },
          )}
        >
          {t("checkoutPayment.reviewHeading")}
        </h2>
      </div>
      {isOpen && previousStepsCompleted && (
        <>
          {ertesites ? <div className="mb-6">{ertesites}</div> : null}
          <div className="mb-6">
            <AszfMondat />
          </div>
          <PaymentButton
            cart={cart}
            fizetesiSzerep={fizetesiSzerep}
            stripeKozos={searchParams.get("fizetes") === "stripe"}
            data-testid="submit-order-button"
          />
        </>
      )}
    </section>
  )
}

export default Review
