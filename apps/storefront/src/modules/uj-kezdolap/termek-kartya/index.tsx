import Image from "next/image"

import { DEFAULT_LOCALE, type Locale } from "@lib/i18n/locale"
import { getProductPrice } from "@lib/util/get-product-price"
import type { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { KARTYA } from "@modules/common/megjelenes"
import PreviewPrice from "@modules/products/components/product-preview/price"
import { uniquePieceOf } from "@modules/products/components/stock-state/availability"
import UniquePieceBadge from "@modules/products/components/unique-piece-badge"

/**
 * AZ A V2 "MOSTERKEZETT" SOR KARTYAJA (card e9517f61; acrobot 71423: "a kep alatt feher sav van, a kepet toltsd ki, object-fit: cover a teljes kartya-kepteruletre").
 *
 * A KOZOS TERMEKKARTYA (`ProductPreview`) SZANDEKOSAN `contain`: Balazs 2026-09-14-en a levagott beszallitoi csomagolas-fotokra szolt ("nagyon nagyok a kepek, egyseges megjelenes"), es a negyzetes
 * doboz a nem negyzetes fotok korul ures savot hagy. Az elo allat sor mas eset: a fotok a bolt SAJAT, fekvo kepei egy akvarium-kep jellegevel, a mockup is kitoltott, 4:3 kepteruletet mutat. Ezert
 * ITT a kep kitolti a teruletet (`cover`), ES CSAK ITT: a tobbi lista valtozatlan. A kep kozepre vagva marad, a termek neve es ara a kep alatt all, mint a kozos kartyan.
 */
export default function UjTermekKartya({
  product,
  elso = false,
  locale = DEFAULT_LOCALE,
}: {
  product: HttpTypes.StoreProduct
  /** a hajtas feletti elso kartya kepe nem lusta */
  elso?: boolean
  locale?: Locale
}) {
  const { cheapestPrice } = getProductPrice({ product })
  const kep = product.thumbnail ?? product.images?.[0]?.url ?? null
  return (
    <LocalizedClientLink
      href={`/termek/${product.handle}`}
      className={`${KARTYA} group block overflow-hidden text-tk-ink transition-[box-shadow,transform] duration-[var(--dur-base)] ease-[var(--ease-out)] hover:-translate-y-1 hover:shadow-[var(--sh-hover)] motion-reduce:hover:translate-y-0`}
      data-testid="uj-termek-kartya"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#e9eef2]">
        {kep ? (
          <Image
            src={kep}
            // ures alt: a nevet a kartya cime (h3) mondja, a felolvaso nem hallja ketszer (barracuda 72214)
            alt=""
            fill
            quality={50}
            priority={elso}
            draggable={false}
            sizes="(max-width: 576px) 50vw, (max-width: 1100px) 33vw, 240px"
            className="object-cover object-center transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
            data-testid="uj-termek-kep"
          />
        ) : null}
        {uniquePieceOf(product.metadata) ? (
          <UniquePieceBadge locale={locale} />
        ) : null}
      </div>
      <div className="space-y-1 p-3">
        <p
          className="line-clamp-2 font-text text-h3"
          data-testid="product-title"
        >
          {product.title}
        </p>
        {/* a kozos arkomponens sajat, szurke 14 px-es bekezdest rajzol: az ar a kartya-ar token (18 px, tinta, 600), mint a kategoria-lista kartyajan */}
        <div
          className="font-num text-price-card [&_[data-testid=original-price]]:!text-small [&_[data-testid=original-price]]:!text-tk-muted [&_[data-testid=price]]:![color:inherit] [&_[data-testid=price]]:![font:inherit]"
          data-testid="uj-termek-kartya-ar"
        >
          {cheapestPrice ? <PreviewPrice price={cheapestPrice} /> : null}
        </div>
      </div>
    </LocalizedClientLink>
  )
}
