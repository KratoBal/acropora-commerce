"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import {
  kosarOsszegek,
  type KosarOsszegekBemenet,
} from "@lib/util/kosar-osszegek"
import { convertToLocale } from "@lib/util/money"
import React from "react"

type CartTotalsProps = {
  totals: KosarOsszegekBemenet
  /**
   * A SZALLITAS MEG NINCS KIVALASZTVA (az A v2 penztar cim-lepese, Picasso 72867: a "0 Ft" hamisan azt allitana, hogy ingyenes): a sor "a kovetkezo lepesben" szoveget kap, a Fizetendo alatt pedig
   * "Szallitasi dij nelkul". Hianyzik: a regi sor (az osszeg).
   */
  szallitasKesobb?: boolean
  /** The cart already has a shipping method, so the sums count it: only then can the "still the earlier method" line be true. */
  vanSzallitasiMod?: boolean
  /** Nothing to deliver (a gift-card-only cart): no shipping row and no line about it (card 125456f5). */
  nincsSzallitas?: boolean
}

/**
 * A PÉNZTÁR OLDALSÁVJÁNAK ÖSSZEGZÉSE. A számolás a közös `kosarOsszegek`-é (a
 * kosár oldal összegzése is azt használja), itt a kirajzolás és a szövegek
 * vannak; a szövegek a kosár oldal kulcsai (`cartPage.*`), mert a két oldal
 * ugyanazokat a sorokat nevezi meg.
 *
 * A RÉSZÖSSZEG BRUTTÓ (mérve egy valódi kosáron a teszt bolton, 2026-09-07:
 * nettó 944,88 + adó 255,12 = 1200, és a termékoldalon 1200 áll), a szállítás is
 * (2026-09-29, GLS csomagpont: nettó 2755,91 + adó 744,09 = 3500). Az áfa sora
 * INFORMÁCIÓS ("ebből"), nem összeadandó. A `Fizetendő` mindig a `total`.
 * Az áfa kulcsa szándékosan nem áll ki: vegyes kosárban két kulcs keveredhet,
 * és egy kiírt százalék átlagot állítana. Az összeg mindig igaz, a kulcs nem.
 */
const CartTotals: React.FC<CartTotalsProps> = ({
  totals,
  szallitasKesobb = false,
  vanSzallitasiMod = false,
  nincsSzallitas = false,
}) => {
  const t = useTranslate()
  const o = kosarOsszegek(totals)
  const penz = (amount: number) =>
    convertToLocale({ amount, currency_code: o.currencyCode })

  return (
    <div>
      <div className="flex flex-col gap-y-2 text-[14px] leading-[22px] text-acr-slate">
        <div className="flex items-center justify-between">
          <span>{t("cartPage.subtotal")}</span>
          <span data-testid="cart-subtotal" data-value={o.itemGross}>
            {penz(o.itemGross)}
          </span>
        </div>
        {/* the cash-on-delivery fee is not an item (Balázs, 2026-12-14, 0a1b0ee6): its own row before the order is placed */}
        {!!o.codFee && (
          <div className="flex items-center justify-between">
            <span>{t("cartPage.codFee")}</span>
            <span data-testid="cart-cod-fee" data-value={o.codFee}>
              {penz(o.codFee)}
            </span>
          </div>
        )}
        {nincsSzallitas ? null : (
          <div className="flex items-center justify-between gap-4">
            <span>{t("cartPage.shipping")}</span>
            {szallitasKesobb ? (
              <span className="text-right" data-testid="cart-shipping-kesobb">
                {t("cartPage.shippingNextStep")}
              </span>
            ) : (
              <span data-testid="cart-shipping" data-value={o.shippingGross}>
                {penz(o.shippingGross)}
              </span>
            )}
          </div>
        )}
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
        {!!o.points && (
          <div className="flex items-center justify-between">
            <span>{t("guestOrder.pointsLine")}</span>
            <span data-testid="cart-points" data-value={o.points}>
              - {penz(o.points)}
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
      <div className="mt-4 flex items-center justify-between border-t border-acr-line pt-4 text-acr-ink">
        <span className="text-[16px] font-medium leading-[26px]">
          {t("cartPage.payable")}
        </span>
        <span
          className="text-[24px] font-semibold leading-[30px]"
          data-testid="cart-total"
          data-value={o.total}
        >
          {penz(o.total)}
        </span>
      </div>
      {vanSzallitasiMod && (
        // hidden until a pickup-point method is picked and its point is not (styles/globals.css): the sums still count the earlier method
        <p
          className="cart-shipping-fuggoben mt-2 text-[13px] leading-5 text-acr-slate"
          role="status"
          data-testid="cart-shipping-fuggoben"
        >
          {t("cartPage.shippingPending")}
        </p>
      )}
      {szallitasKesobb && !nincsSzallitas && (
        <p
          className="mt-1 text-right text-[14px] leading-[22px] text-acr-slate"
          data-testid="cart-total-szallitas-nelkul"
        >
          {t("cartPage.payableWithoutShipping")}
        </p>
      )}
    </div>
  )
}

export default CartTotals
