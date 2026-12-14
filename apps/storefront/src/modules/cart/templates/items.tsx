import { KARTYA, LINK } from "@modules/common/megjelenes"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import repeat from "@lib/util/repeat"
import { dijSor } from "@lib/util/rendeles-reszletek"
import { localeOf } from "@lib/i18n/locale"
import { HttpTypes } from "@medusajs/types"
import type { ReactNode } from "react"

import Item from "@modules/cart/components/item"
import StepIndicator from "@modules/cart/components/step-indicator"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import SkeletonLineItem from "@modules/skeletons/components/skeleton-line-item"

type ItemsTemplateProps = {
  cart?: HttpTypes.StoreCart
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
  /**
   * A BAND UNDER THE STEP INDICATOR, OVER THE TITLE (A v2: the free-shipping bar; acrobot 71799: the indicator is the navigation, the bar already speaks of the
   * cart's contents). Missing: nothing is drawn, the page as before.
   */
  sav?: ReactNode
}

const ItemsTemplate = async ({
  cart,
  countryCode,
  sav,
}: ItemsTemplateProps) => {
  const t = await vevoiForditas(localeOf(countryCode))
  // the cash-on-delivery fee is a line in the data, not an item for the customer (Balázs, 2026-12-14, 0a1b0ee6): its own row in the totals
  const items = cart?.items?.filter((item) => !dijSor(item))

  return (
    <div>
      <div className="pb-4">
        <StepIndicator active={0} countryCode={countryCode} />
      </div>
      <div className="flex flex-wrap items-baseline gap-x-4 pb-5">
        {/*
          A TERV FEJLECE. A tetelszam a terv sajat alakja ("4 tétel", mondatkezdo, nem nagybetus), es valodi adatbol jon -- nem diszites. A lap egyetlen
          H1-je (axe `page-has-heading-one`). A cim a tipografiai szerepe (Picasso 2026-12-14): talpatlan, nincs talpas cimbetu.
        */}
        <h1 className="text-h1 text-tk-ink">{t("cartPage.title")}</h1>
        {items?.length ? (
          <span
            className="text-small text-tk-muted"
            data-testid="cart-item-count"
          >
            {t(
              items.length === 1
                ? "cartPage.itemCountOne"
                : "cartPage.itemCount",
              { count: items.length },
            )}
          </span>
        ) : null}
      </div>
      {/* the band under the title (A v2: the free-shipping bar): the title first, then what the cart is missing (Picasso's cart) */}
      {sav ? <div className="pb-5">{sav}</div> : null}
      <div className={`${KARTYA} p-4 small:p-6`}>
        <table className="block w-full border-collapse small:table">
          {/* az oszlopfejek a felolvasonak maradnak (a sorok kartya-alakuak), lathatoan nem rajzolodnak */}
          <thead className="sr-only">
            <tr>
              <th>{t("cartPage.colProduct")}</th>
              <th>{t("cartPage.colName")}</th>
              <th>{t("cartPage.colQuantity")}</th>
              <th>{t("cartPage.colUnitPrice")}</th>
              <th>{t("cartPage.colLineTotal")}</th>
            </tr>
          </thead>
          <tbody className="block small:table-row-group">
            {items
              ? [...items]
                  .sort((a, b) =>
                    (a.created_at ?? "") > (b.created_at ?? "") ? -1 : 1,
                  )
                  .map((item) => (
                    <Item
                      key={item.id}
                      item={item}
                      currencyCode={cart?.currency_code ?? ""}
                    />
                  ))
              : repeat(5).map((i) => <SkeletonLineItem key={i} />)}
          </tbody>
        </table>
      </div>
      {/*
        A TERV KET ZARO SORA. A visszavivo hivatkozas azert kell, mert egy
        kosar, amibol csak elore lehet menni, zsakutca; az afa-mondat pedig a
        terv sajat szovege, es a vevo szamara az arak ertelmezese.
      */}
      <div className="flex flex-col gap-1 pt-5">
        <LocalizedClientLink
          href="/store"
          className={`inline-flex min-h-[var(--touch)] w-fit items-center text-body ${LINK}`}
          data-testid="continue-shopping-link"
        >
          {t("cartPage.continueShopping")}
        </LocalizedClientLink>
        <span className="text-small text-tk-muted">
          {t("cartPage.vatNote")}
        </span>
      </div>
    </div>
  )
}

export default ItemsTemplate
