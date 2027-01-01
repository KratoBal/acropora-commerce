import { retrieveCartShippingClass } from "@lib/data/cart"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { HttpTypes } from "@medusajs/types"
import { splitNoticeProps } from "@modules/cart/components/pickup-notice/pickup-notice"
import SplitNotice from "@modules/cart/components/pickup-notice/split-notice"
import ItemsPreviewTemplate from "@modules/cart/templates/preview"
import DiscountCode from "@modules/checkout/components/discount-code"
import GiftCardCode from "@modules/checkout/components/gift-card-code"
import LoyaltyPoints from "@modules/checkout/components/loyalty-points"
import { pontAllapot } from "@lib/data/husegpont"
import type { PontAllapot } from "@lib/util/husegpont"
import CartTotals from "@modules/common/components/cart-totals"
import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"
import { KARTYA } from "@modules/common/megjelenes"

/**
 * A PÉNZTÁR OLDALSÁVJA: a tételek, a kedvezménykód, az összegek, és UTÁNUK a
 * két rendelés tájékoztatója (acrobot 40169, a kosár sorrendje: előbb a vevő
 * a saját tételét látja, aztán a magyarázatot). A sáv eddig a bal oszlop
 * tetején állt; a szövege, a feltétele és a fizetési módhoz kötött mondata
 * változatlan.
 */
type SzallitasiOsztaly = Parameters<typeof splitNoticeProps>[1]

/** A kirajzolás: a szállítási osztályt a hívó adja (az oldal a háttértől kéri, a próba fix adatot ad). */
export async function CheckoutSummaryView({
  cart,
  countryCode,
  szallitasiOsztaly,
  savMutat = true,
  pontok = null,
}: {
  /** what the shop says about the customer's loyalty points and this cart; null: no row */
  pontok?: PontAllapot | "hiba" | null
  cart: HttpTypes.StoreCart
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
  szallitasiOsztaly: SzallitasiOsztaly
  /** A két rendelés sávja az oldalsávban; az ellenőrzés lépésben a megrendelés gomb fölött áll, ott nem ismétlődik. */
  savMutat?: boolean
}) {
  const t = await vevoiForditas(localeOf(countryCode))
  const a2 = a2Aktiv(process.env)

  return (
    <div className="flex flex-col gap-y-6 small:sticky small:top-4 small:self-start">
      <div
        className={
          a2
            ? `${KARTYA} flex flex-col gap-y-4 p-6`
            : "flex flex-col gap-y-4 border border-acr-line bg-acr-white p-[22px]"
        }
        data-testid="checkout-summary"
      >
        <h2
          className={
            a2
              ? "font-text text-h2 text-tk-ink"
              : "font-kiemelt text-[28px] font-normal leading-[34px] tracking-[-0.01em] text-acr-ink"
          }
        >
          {t("checkoutPage.summaryHeading")}
        </h2>
        <ItemsPreviewTemplate cart={cart} />
        <DiscountCode cart={cart} />
        <GiftCardCode cart={cart} />
        <LoyaltyPoints cart={cart} allapot={pontok} />
        <CartTotals
          totals={cart}
          szallitasKesobb={a2 && (cart.shipping_methods?.length ?? 0) === 0}
          vanSzallitasiMod={(cart.shipping_methods?.length ?? 0) > 0}
          nincsSzallitas={digitalisKosar(cart)}
        />
      </div>
      {savMutat ? (
        <SplitNotice
          {...splitNoticeProps(
            cart.items ?? [],
            szallitasiOsztaly,
            cart.payment_collection?.payment_sessions?.find(
              (session) => session.status === "pending",
            )?.provider_id,
          )}
          kosar={cart}
          countryCode={countryCode}
        />
      ) : null}
    </div>
  )
}

export default async function CheckoutSummary({
  cart,
  countryCode,
  savMutat = true,
}: {
  cart: HttpTypes.StoreCart
  countryCode: string
  savMutat?: boolean
}) {
  // P4-2: a két rendelés sávja a leadásnál is látszik (Balázs, 2026-09-29).
  const [szallitasiOsztaly, pontok] = await Promise.all([
    retrieveCartShippingClass(),
    pontAllapot(),
  ])
  return (
    <CheckoutSummaryView
      cart={cart}
      countryCode={countryCode}
      szallitasiOsztaly={szallitasiOsztaly}
      savMutat={savMutat}
      pontok={pontok}
    />
  )
}
