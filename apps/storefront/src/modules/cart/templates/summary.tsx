"use client"

import { useTranslateFor } from "@lib/i18n/use-translate"
import { localeOf } from "@lib/i18n/locale"
import { kosarOsszegek } from "@lib/util/kosar-osszegek"
import {
  kosarAfaKulcs,
  modvaltasOsszeg,
  utanvetDijNelkul,
  nemMegyNullaAla,
} from "@lib/util/kosar-modvaltas-osszeg"
import { dijSor } from "@lib/util/rendeles-reszletek"
import { kosarTetelUjjlenyomat } from "@lib/util/kosar-tetelek"
import { convertToLocale } from "@lib/util/money"
import { HttpTypes } from "@medusajs/types"
import DiscountCode from "@modules/checkout/components/discount-code"
import GiftCardCode from "@modules/checkout/components/gift-card-code"
import LoyaltyPoints from "@modules/checkout/components/loyalty-points"
import type { PontAllapot } from "@lib/util/husegpont"
import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_PRIMARY, KARTYA } from "@modules/common/megjelenes"
import { useParams } from "next/navigation"
import { useEffect, useState } from "react"
import {
  mentElovalasztast,
  olvasElovalasztast,
} from "@lib/util/szallitas-eloval"
import {
  bongeszoTarolo,
  megerositettMod,
} from "@lib/util/szallitas-megerosites"
import SzallitasValaszto from "../components/szallitas-valaszto"
import type { ValasztoSor } from "../components/szallitas-valaszto/sorok"

type SummaryProps = {
  /** what the shop says about the customer's loyalty points and this cart; null: no row */
  pontok?: PontAllapot | "hiba" | null
  cart: HttpTypes.StoreCart
  /**
   * A SZALLITASI MOD VALASZTOJA (A v2, acrobot 73256 "(A)": CSAK elovalasztas, bolti iras nelkul): a sorok kesz szovegekkel (a bolt valaszabol, `szallitasValasztoSorok`). Hianyzik: az osszegzes a regi.
   */
  szallitas?: {
    sorok: ValasztoSor[]
    /** a kosarban csak elo allat van (egyetlen mod, nincs mit valasztani) */
    csakBolti: boolean
    /** vegyes kosar: a futar-modok csak a kiszallitando rendelesre vonatkoznak */
    szetvalasztott: boolean
  }
}

/**
 * A KOSAR GOMBJA A SZALLITASI LEPESRE VISZ, HA A MOD NEM MEGEROSITETT (acrobot 75523/75530): a kosarban allo szallitasi mod nem bizonyitek arra, hogy a vevo valasztott (`szallitas-megerosites`),
 * ezert csak a MEGEROSITETT mod ugorja at a szallitasi lepest. A bongeszo tarolojat az oldal betoltese utan olvassuk: addig (es tarolo nelkul) a biztonsagos ut, a szallitasi lepes all.
 */
function getCheckoutStep(
  cart: HttpTypes.StoreCart,
  megerositett: string | null,
) {
  // no billing address: a colleague's cart (`/kosar-link`); the customer confirms it in the address step
  if (
    !cart?.shipping_address?.address_1 ||
    !cart.billing_address ||
    !cart.email
  ) {
    return "address"
  }
  // a gift-card cart has no delivery step (card 125456f5)
  if (digitalisKosar(cart)) return "payment"
  const mod = cart.shipping_methods?.at(-1)?.shipping_option_id
  if (!mod || mod !== megerositett) return "delivery"
  return "payment"
}

/**
 * AZ ÖSSZEGZÉS A KOSÁR JOBB OLDALÁN. A sorok számolása a közös
 * `kosarOsszegek`-é (a pénztár oldalsávja, a `CartTotals` is azt használja); a
 * kosár a saját kirajzolását adja, UGYANAZOKKAL a `data-testid` és `data-value`
 * jelölőkkel, hogy a mérések és a végpont-tesztek ne változzanak.
 */
const Summary = ({ cart, szallitas, pontok = null }: SummaryProps) => {
  const { countryCode } = useParams() as { countryCode: string }
  const t = useTranslateFor(localeOf(countryCode))
  // a kosar tartalma: a vevo szallitasi valasztasa ehhez kotott (`kosar-tetelek`), egy torles vagy uj termek utan nem marad ervenyben
  const tetelek = kosarTetelUjjlenyomat(cart.items)
  const [megerositett, setMegerositett] = useState<string | null>(null)
  useEffect(() => {
    try {
      setMegerositett(
        megerositettMod(
          bongeszoTarolo(),
          cart.id,
          cart.shipping_methods?.at(-1)?.shipping_option_id,
          tetelek,
        ),
      )
    } catch {
      // nincs tarolo: a szallitasi lepes all
    }
  }, [cart.id, cart.shipping_methods, tetelek])
  const step = getCheckoutStep(cart, megerositett)

  // az elovalasztott szallitasi mod (a bongeszo munkamenetben, ehhez a kosarhoz kotve); csak olyan, ami a bolt mostani sorai kozt van
  const [valasztott, setValasztott] = useState<string | null>(null)
  useEffect(() => {
    if (!szallitas) return
    if (szallitas.csakBolti && szallitas.sorok.length === 1) {
      setValasztott(szallitas.sorok[0]!.azonosito)
      return
    }
    try {
      const tarolt = olvasElovalasztast(window.sessionStorage, cart.id, tetelek)
      // ha a valasztas mar nem erre a kosarra szolt (tetelek valtoztak), a kijeloles megszunik
      setValasztott(
        tarolt && szallitas.sorok.some((s) => s.azonosito === tarolt)
          ? tarolt
          : null,
      )
    } catch {
      // nincs tarolo: nincs elovalasztas
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.id, tetelek])
  const kivalasztottSor =
    szallitas?.sorok.find((s) => s.azonosito === valasztott) ?? null
  const valaszt = (azonosito: string) => {
    setValasztott(azonosito)
    try {
      mentElovalasztast(window.sessionStorage, cart.id, azonosito, tetelek)
    } catch {
      // nincs tarolo
    }
  }

  /*
    A VALASZTO LATSZIK (a mod nincs megerositve): az osszegzes a KIVALASZTOTT sor dijat szamolja, nem a kosarban allo (peldaul a penztarbol visszalepve a korabbi GLS) modet (Balazs 2026-12-17 08:57,
    acrobot 75900/75901: "Atvetel uzletben kijelolve, de a Szallitas sor 3 500 Ft"). Nincs kivalasztott sor: szallitas nelkul, megjegyzessel (`kosar-modvaltas-osszeg`).
  */
  const valasztoLatszik = !!szallitas && !megerositett
  const alapOsszegek = kosarOsszegek(cart)
  const szallitasosOsszegek = valasztoLatszik
    ? modvaltasOsszeg(alapOsszegek, {
        kosarbanVanMod: !!cart.shipping_methods?.length,
        kosarModAfa: cart.shipping_tax_total ?? 0,
        afaKulcs: kosarAfaKulcs(cart),
        dij: kivalasztottSor?.dij ?? null,
      })
    : alapOsszegek
  // the fee belongs to the cart's shipping method: not counted here while that method is not (the row says "A pénztárban választod")
  const kosarModSzamit = !valasztoLatszik && !!cart.shipping_methods?.length
  const o = nemMegyNullaAla(
    kosarModSzamit
      ? szallitasosOsszegek
      : utanvetDijNelkul(
          szallitasosOsszegek,
          (cart.items ?? [])
            .filter((item) => dijSor(item))
            .reduce((osszeg, item) => osszeg + (item.tax_total ?? 0), 0),
        ),
  )
  const szallitasBenne = valasztoLatszik
    ? kivalasztottSor?.dij != null
    : !!cart.shipping_methods?.length
  const penz = (amount: number) =>
    convertToLocale({ amount, currency_code: o.currencyCode })

  return (
    <div className={`${KARTYA} flex flex-col gap-y-4 p-6`}>
      <h2 className="text-h2 text-tk-ink">{t("cartPage.summaryHeading")}</h2>
      {/* a kod-mezok visszafogott szoveges linkek, kis kozzel (Balazs: az alahuzott kek link nagy hezaggal nem szep) */}
      <div className="flex flex-col">
        <DiscountCode cart={cart} />
        <GiftCardCode cart={cart} osszeg={o.giftCard} bekeres={false} />
        <LoyaltyPoints cart={cart} allapot={pontok} penztarban={false} />
      </div>
      <div className="flex flex-col gap-y-2 border-t border-tk-line pt-4 text-body text-tk-ink">
        <div className="flex items-center justify-between">
          <span>{t("cartPage.subtotal")}</span>
          <span
            className="font-num font-semibold"
            data-testid="cart-subtotal"
            data-value={o.itemGross}
          >
            {penz(o.itemGross)}
          </span>
        </div>
        {/* the cash-on-delivery fee is not an item (Balázs, 2026-12-14, 0a1b0ee6): its own row, never in the subtotal */}
        {!!o.codFee && (
          <div className="flex items-center justify-between">
            <span>{t("cartPage.codFee")}</span>
            <span
              className="font-num font-semibold"
              data-testid="cart-cod-fee"
              data-value={o.codFee}
            >
              {penz(o.codFee)}
            </span>
          </div>
        )}
        {digitalisKosar(cart) ? null : (
          <div className="flex items-center justify-between gap-4">
            <span>{t("cartPage.shipping")}</span>
            <span
              className="text-right font-num font-semibold"
              data-testid="cart-shipping"
              data-value={o.shippingGross}
            >
              {/* no shipping method chosen yet: no price to name (the "0 Ft" read as "free"); the checkout is where it is chosen */}
              {!valasztoLatszik && cart.shipping_methods?.length
                ? penz(o.shippingGross)
                : szallitas
                  ? kivalasztottSor
                    ? (kivalasztottSor.jobb?.szoveg ??
                      t("cartPage.shippingSeenAtCheckout"))
                    : szallitas.csakBolti
                      ? t("cartPage.shippingPickupOnly")
                      : szallitas.szetvalasztott
                        ? t("cartPage.shippingAtCheckoutSplit")
                        : t("cartPage.shippingAtCheckout")
                  : t("cartPage.shippingAtCheckout")}
            </span>
          </div>
        )}
        {szallitas && !megerositett ? (
          <SzallitasValaszto
            sorok={szallitas.sorok}
            kivalasztott={valasztott}
            onValaszt={valaszt}
            cimke={t("cartPage.shipMethodLegend")}
          />
        ) : null}
        {!!o.shippingDiscount && (
          <div className="flex items-center justify-between">
            <span>{t("cartPage.shippingDiscount")}</span>
            <span
              className="font-num font-semibold text-tk-ok"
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
              className="font-num font-semibold text-tk-ok"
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
            <span
              className="font-num font-semibold"
              data-testid="cart-gift-card"
              data-value={o.giftCard}
            >
              - {penz(o.giftCard)}
            </span>
          </div>
        )}
        {!!o.points && (
          <div className="flex items-center justify-between">
            <span>{t("guestOrder.pointsLine")}</span>
            <span
              className="font-num font-semibold"
              data-testid="cart-points"
              data-value={o.points}
            >
              - {penz(o.points)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between text-small text-tk-muted">
          <span>{t("cartPage.vat")}</span>
          <span data-testid="cart-taxes" data-value={o.tax}>
            {penz(o.tax)}
          </span>
        </div>
      </div>
      <div className="flex items-baseline justify-between border-t border-tk-line pt-4 text-tk-ink">
        <span className="text-h3">{t("cartPage.payable")}</span>
        <span
          className="font-num text-price-total"
          data-testid="cart-total"
          data-value={o.total}
          // a vegosszeg valtozasat a felolvaso bejelenti (barracuda 16. pont)
          aria-live="polite"
          aria-atomic="true"
        >
          {penz(o.total)}
        </span>
      </div>
      {/* no shipping method chosen: the total has no shipping fee in it, and the buyer should not read it as the final amount (Picasso 71975) */}
      {szallitasBenne || digitalisKosar(cart) ? null : (
        <p
          className="-mt-2 text-right text-small text-tk-muted"
          data-testid="cart-total-note"
        >
          {t("cartPage.payableWithoutShipping")}
        </p>
      )}
      {/*
        A FO MUVELET, TELEFONON RAGASZTOTT ALSO SAV (acrobot 72004, Picasso 72000): a "Tovabb a fizeteshez" gomb telefonon a lap aljan allt (~1600 px egy
        tetelnel), tobb tetelnel meg lejjebb. Egyetlen elem marad (a `data-testid` egyedi): telefonon a kepernyo aljara rogzitett sav a vegosszeggel es a
        gombbal, asztalon a kartya aljan a teljes szelessegu gomb.
      */}
      <div
        data-also-sav=""
        className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t border-tk-line bg-tk-surface px-4 py-3 shadow-[0_-8px_24px_-12px_rgba(13,34,53,.25)] small:static small:block small:border-0 small:bg-transparent small:p-0 small:shadow-none"
      >
        <span
          className="font-num text-price-card text-tk-ink small:hidden"
          aria-hidden="true"
          data-testid="cart-total-bar"
        >
          {penz(o.total)}
        </span>
        <LocalizedClientLink
          href={"/checkout?step=" + step}
          className={`${BTN_PRIMARY} flex-1 small:w-full`}
          data-testid="checkout-button"
        >
          {t("cartPage.toCheckout")}
        </LocalizedClientLink>
      </div>
    </div>
  )
}

export default Summary
