import { HttpTypes } from "@medusajs/types"

import type { Translate } from "@lib/i18n/dictionary"
import { tetelSor } from "@lib/util/fizetesi-oldal"
import { kosarOsszegek } from "@lib/util/kosar-osszegek"
import { dijSor } from "@lib/util/rendeles-reszletek"
import { arSzoveg } from "@lib/util/ar-szoveg"
import { rendelesSorCsokkentes } from "@lib/util/get-product-price"
import { convertToLocale } from "@lib/util/money"
import DiscountCode from "@modules/checkout/components/discount-code"
import GiftCardCode from "@modules/checkout/components/gift-card-code"
import LoyaltyPoints from "@modules/checkout/components/loyalty-points"
import type { PontAllapot } from "@lib/util/husegpont"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_SECONDARY, KARTYA } from "@modules/common/megjelenes"
import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"
import { jovairassalFizetve } from "@lib/util/husegpont"

/** A cselekvo gomb helye az osszesitoben: a fizetesi resz ide rajzolja (portal). */
export const PENZTAR_CTA_HELY = "penztar-cta-hely"

/**
 * "Rendelésed" (Figma 209:3 jobb oszlop, mobilon "Összesítés"): a tetelek, a
 * termekek es a szallitas brutto osszege, a fizetendo, es a CTA helye. Az
 * osszegek ugyanabbol a mezokbol jonnek, mint a kosar-osszegzoben (brutto:
 * reszosszeg + ado), a szam itt sem talalgatas.
 */
export default function Rendelesed({
  cart,
  t,
  ertesites,
  a2 = false,
  utanvetValaszthato = false,
  pontok = null,
}: {
  /** what the shop says about the customer's loyalty points and this cart; null: no row */
  pontok?: PontAllapot | "hiba" | null
  /**
   * Cash on delivery is among the methods offered for THIS cart. The sentence that the total changes with COD stands only then
   * (acrobot 85124): on a card-only GLS locker it promised a choice that is not there.
   */
  utanvetValaszthato?: boolean
  /** Az A v2 megjelenes (a szerver-oldal olvassa a kapcsolot): kozos kartya, h2 szerep. Hianyzik: a regi. */
  a2?: boolean
  cart: HttpTypes.StoreCart
  /**
   * the page's translator, with the customer texts edited in the OS (`vevoiForditas`, card 7bfca4eb): the payment page hands it
   * down, because this file also sits in the client bundle (`PENZTAR_CTA_HELY`) and cannot fetch them itself
   */
  t: Translate
  /**
   * A TÁJÉKOZTATÓ A MEGRENDELÉS GOMB KÖZVETLEN FÖLÖTT (acrobot 40220, P4-2: „a
   * leadásnál is jól láthatóan”): a gomb helye (`PENZTAR_CTA_HELY`) közvetlenül
   * utána áll, asztalin és telefonon is. Ha nincs mit mondani, nincs sáv.
   */
  ertesites?: React.ReactNode
}) {
  const penz = (amount: number) =>
    convertToLocale({ amount, currency_code: cart.currency_code })
  // the cash-on-delivery fee is a line in the data, not an item for the customer (Balázs, 2026-12-14, 0a1b0ee6): it is left out of
  // the list and of "Termékek", and has its own row, as in the cart totals (`kosarOsszegek`)
  // az ajándékkártya (`giftCard`) fizetőeszköz: külön sor, a `total` már nélküle áll (495c0007)
  const {
    itemGross: termekek,
    codFee,
    shippingGross: szallitas,
    shippingDiscount: szallitasiKedvezmeny,
    discount: kedvezmeny,
    giftCard: ajandekkartya,
    points: pont,
  } = kosarOsszegek(cart)

  return (
    <section
      className={
        a2
          ? `${KARTYA} p-4 small:p-6`
          : "border border-acr-line bg-acr-white px-4 py-5 small:px-6 small:py-6"
      }
      data-testid="rendelesed"
    >
      <h2
        className={
          a2
            ? "mb-4 font-text text-h2 text-tk-ink"
            : "mb-4 text-[22px] font-normal leading-[28px] text-acr-ink small:text-[26px] small:leading-[32px]"
        }
      >
        <span className="small:hidden">
          {t("checkoutPayment.summaryShort")}
        </span>
        <span className="hidden small:inline">
          {t("checkoutPayment.yourOrder")}
        </span>
      </h2>
      <ul className="flex flex-col gap-3 text-[13px] text-acr-slate">
        {(cart.items ?? [])
          .filter((tetel) => !dijSor(tetel))
          .map((tetel) => {
            /*
            ÁRCSÖKKENTÉS A SORON (acrobot 64729, card 90c54873): ahol az árcsökkentés látszik (terméklap, kosár, a pénztár cím-, szállítás- és
            ellenőrzés-lépése), ott a „Korábbi legalacsonyabb ár” is áll, ezen a lépésen is. Ugyanaz a döntő függvény (`rendelesSorCsokkentes`, a sor
            saját másolatából, csak akciós ár mellett készül), mint a kosár soráé; adat nélkül, vagy ha a fizetendő nem kisebb a referenciánál, csak a fizetendő ár látszik.
          */
            const csokkentes = rendelesSorCsokkentes(tetel, cart.currency_code)
            return (
              <li
                key={tetel.id}
                className="flex justify-between gap-4"
                data-testid="rendelesed-tetel"
              >
                <span className="min-w-0">{tetelSor(tetel)}</span>
                <span className="shrink-0 text-right text-acr-ink">
                  {csokkentes ? (
                    <span className="block text-acr-slate">
                      <span data-testid="rendelesed-referencia-felirat">
                        {t("product.originalPrice")}{" "}
                      </span>
                      <span
                        className="line-through"
                        data-testid="rendelesed-eredeti-ar"
                      >
                        {penz(csokkentes.line_reference_number)}
                      </span>
                    </span>
                  ) : null}
                  {penz(Number(tetel.total ?? 0))}
                </span>
              </li>
            )
          })}
      </ul>
      <div className="mt-4">
        <DiscountCode cart={cart} />
        <GiftCardCode cart={cart} />
        <LoyaltyPoints cart={cart} allapot={pontok} />
      </div>
      <div className="my-4 h-px bg-acr-line" />
      <dl className="flex flex-col gap-3 text-[13px] text-acr-slate">
        <div className="flex justify-between">
          <dt>{t("checkoutPayment.products")}</dt>
          <dd
            className="text-acr-ink"
            data-testid="rendelesed-termekek"
            data-value={termekek}
          >
            {penz(termekek)}
          </dd>
        </div>
        {digitalisKosar(cart) ? null : (
          <div className="flex justify-between">
            <dt>{t("checkoutPayment.shipping")}</dt>
            <dd className="text-acr-ink">
              {arSzoveg(szallitas, cart.currency_code, t)}
            </dd>
          </div>
        )}
        {szallitasiKedvezmeny > 0 ? (
          <div
            className="flex justify-between"
            data-testid="rendelesed-szallitasi-kedvezmeny"
          >
            <dt>{t("cartPage.shippingDiscount")}</dt>
            <dd className="text-acr-ink">- {penz(szallitasiKedvezmeny)}</dd>
          </div>
        ) : null}
        {codFee > 0 ? (
          <div className="flex justify-between">
            <dt>{t("cartPage.codFee")}</dt>
            <dd
              className="text-acr-ink"
              data-testid="rendelesed-utanvet-dij"
              data-value={codFee}
            >
              {penz(codFee)}
            </dd>
          </div>
        ) : null}
        {kedvezmeny > 0 ? (
          <div className="flex justify-between">
            <dt>{t("checkoutPayment.discount")}</dt>
            <dd className="text-acr-ink">- {penz(kedvezmeny)}</dd>
          </div>
        ) : null}
        {ajandekkartya > 0 ? (
          <div
            className="flex justify-between"
            data-testid="rendelesed-ajandekkartya"
          >
            <dt>{t("cartPage.giftCard")}</dt>
            <dd className="text-acr-ink">- {penz(ajandekkartya)}</dd>
          </div>
        ) : null}
        {pont > 0 ? (
          <div className="flex justify-between" data-testid="rendelesed-pont">
            <dt>{t("guestOrder.pointsLine")}</dt>
            <dd className="text-acr-ink">- {penz(pont)}</dd>
          </div>
        ) : null}
      </dl>
      <div className="my-4 h-px bg-acr-line" />
      <div className="flex items-baseline justify-between">
        <span className="text-[15px] font-medium text-acr-ink">
          {t("checkoutPayment.payable")}
        </span>
        <span
          className="text-[26px] font-semibold text-acr-ink"
          data-testid="rendelesed-fizetendo"
        >
          {penz(cart.total ?? 0)}
        </span>
      </div>
      {ertesites ? <div className="mt-4">{ertesites}</div> : null}
      <div id={PENZTAR_CTA_HELY} className="mt-4 flex flex-col gap-3" />
      <LocalizedClientLink
        // csak ajandekkartya (fc2b3d19, S4): szallitasi lepes nincs, az adatok a cim lepeseben allnak
        href={
          digitalisKosar(cart)
            ? "/checkout?step=address"
            : "/checkout?step=delivery"
        }
        className={
          a2
            ? `${BTN_SECONDARY} mt-3 w-full`
            : "mt-3 flex h-11 items-center justify-center border border-acr-line text-[14px] font-medium text-acr-ink hover:border-acr-slate"
        }
        data-testid="vissza-az-adatokhoz"
      >
        {t("checkoutPayment.backToDetails")}
      </LocalizedClientLink>
      {!utanvetValaszthato || jovairassalFizetve(cart) ? null : (
        <p
          className={
            a2
              ? "mt-3 font-text text-small text-tk-ink"
              : "mt-3 text-[12px] leading-[17px] text-acr-slate"
          }
          data-testid="vegosszeg-tajekoztato"
        >
          {t("checkoutPayment.totalFixed")}
        </p>
      )}
    </section>
  )
}
