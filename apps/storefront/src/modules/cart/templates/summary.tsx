"use client"

import { useTranslateFor } from "@lib/i18n/use-translate"
import { localeOf } from "@lib/i18n/locale"
import { kosarOsszegek } from "@lib/util/kosar-osszegek"
import { convertToLocale } from "@lib/util/money"
import { HttpTypes } from "@medusajs/types"
import DiscountCode from "@modules/checkout/components/discount-code"
import GiftCardCode from "@modules/checkout/components/gift-card-code"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { useParams } from "next/navigation"

type SummaryProps = {
  cart: HttpTypes.StoreCart
}

function getCheckoutStep(cart: HttpTypes.StoreCart) {
  if (!cart?.shipping_address?.address_1 || !cart.email) {
    return "address"
  } else if (cart?.shipping_methods?.length === 0) {
    return "delivery"
  } else {
    return "payment"
  }
}

/**
 * AZ ÖSSZEGZÉS A KOSÁR JOBB OLDALÁN. A sorok számolása a közös
 * `kosarOsszegek`-é (a pénztár oldalsávja, a `CartTotals` is azt használja); a
 * kosár a saját kirajzolását adja, UGYANAZOKKAL a `data-testid` és `data-value`
 * jelölőkkel, hogy a mérések és a végpont-tesztek ne változzanak.
 */
const Summary = ({ cart }: SummaryProps) => {
  const { countryCode } = useParams() as { countryCode: string }
  const t = useTranslateFor(localeOf(countryCode))
  const step = getCheckoutStep(cart)

  const o = kosarOsszegek(cart)
  const penz = (amount: number) =>
    convertToLocale({ amount, currency_code: o.currencyCode })

  return (
    <div className="flex flex-col gap-y-4 border border-acr-line bg-acr-white p-[22px]">
      <h2 className="font-kiemelt text-[28px] font-normal leading-[34px] tracking-[-0.01em] text-acr-ink">
        {t("cartPage.summaryHeading")}
      </h2>
      <DiscountCode cart={cart} />
      <GiftCardCode cart={cart} />
      <div className="flex flex-col gap-y-2 border-t border-acr-line pt-4 text-[14px] leading-[22px] text-acr-slate">
        <div className="flex items-center justify-between">
          <span>{t("cartPage.subtotal")}</span>
          <span data-testid="cart-subtotal" data-value={o.itemGross}>
            {penz(o.itemGross)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>{t("cartPage.shipping")}</span>
          <span data-testid="cart-shipping" data-value={o.shippingGross}>
            {/* no shipping method chosen yet: no price to name (the "0 Ft" read as "free"); the checkout is where it is chosen */}
            {cart.shipping_methods?.length
              ? penz(o.shippingGross)
              : t("cartPage.shippingAtCheckout")}
          </span>
        </div>
        {!!o.shippingDiscount && (
          <div className="flex items-center justify-between">
            <span>{t("cartPage.shippingDiscount")}</span>
            <span
              className="text-acr-ocean"
              data-testid="cart-shipping-discount"
              data-value={o.shippingDiscount}
            >
              - {penz(o.shippingDiscount)}
            </span>
          </div>
        )}
        {!!o.discount && (
          <div className="flex items-center justify-between">
            <span>{t("cartPage.discount")}</span>
            <span
              className="text-acr-ocean"
              data-testid="cart-discount"
              data-value={o.discount}
            >
              - {penz(o.discount)}
            </span>
          </div>
        )}
        {!!o.giftCard && (
          <div className="flex items-center justify-between">
            <span>{t("cartPage.giftCard")}</span>
            <span data-testid="cart-gift-card" data-value={o.giftCard}>
              - {penz(o.giftCard)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span>{t("cartPage.vat")}</span>
          <span data-testid="cart-taxes" data-value={o.tax}>
            {penz(o.tax)}
          </span>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-acr-line pt-4 text-acr-ink">
        <span className="text-[16px] font-medium leading-[26px]">
          {t("cartPage.payable")}
        </span>
        <span
          className="text-[24px] leading-[30px]"
          data-testid="cart-total"
          data-value={o.total}
        >
          {penz(o.total)}
        </span>
      </div>
      {/* no shipping method chosen: the total has no shipping fee in it, and the buyer should not read it as the final amount (Picasso 71975) */}
      {cart.shipping_methods?.length ? null : (
        <p
          className="-mt-2 text-right text-[13px] leading-[20px] text-acr-slate"
          data-testid="cart-total-note"
        >
          {t("cartPage.payableWithoutShipping")}
        </p>
      )}
      <LocalizedClientLink
        href={"/checkout?step=" + step}
        className="flex h-[48px] w-full items-center justify-center bg-acr-navy text-[14px] font-medium text-acr-white"
        data-testid="checkout-button"
      >
        {t("cartPage.toCheckout")}
      </LocalizedClientLink>
    </div>
  )
}

export default Summary
