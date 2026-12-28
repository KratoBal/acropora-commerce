import { getImageProps } from "next/image"

import type { Translate } from "@lib/i18n/dictionary"
import { getProductPrice } from "@lib/util/get-product-price"
import { termekEsemeny } from "@lib/util/merokod-tetelek"
import type { HttpTypes } from "@medusajs/types"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_SECONDARY, KARTYA } from "@modules/common/megjelenes"
import PreviewPrice from "@modules/products/components/product-preview/price"
import { keszletSor } from "@modules/products/components/stock-state/availability"

import { gyorsKosarFeltetel } from "./a2-gyors-kosar"
import GyorsKosarGomb from "./a2-gyors-kosar-gomb"

/**
 * AZ A V2 TERMEKOLDAL KAPCSOLODO SORAINAK KARTYAJA (card e9517f61, 2. kor; az `irany-A/termek.html` kartyaja): feher kartya, a kep EGESZEN latszik (termekfoto: `contain`, nem vagjuk), a marka kis betuvel,
 * a nev ket sorban, az ar, a keszlet mondata (a termeklista szabalya: `keszletSor`), es egy gomb: "Kosarba" (egy kattintas, ha a feltetel megvan: `gyorsKosarFeltetel`), kulonben "Megnezem" a termeklapra.
 */
export default function A2Kartya({
  product,
  countryCode,
  t,
  eloAllat = false,
  gyorsKosar = true,
}: {
  product: HttpTypes.StoreProduct
  countryCode: string
  /** A vevoi szovegfeluliras-os fordito (a szerver-komponens szerez egyet es adja at). */
  t: Translate
  /**
   * A live animal: no one-click "Kosárba" on its card, only "Megnézem" (the proposal of 2026-12-14, the part both variants share: a live animal is bought on its own page, with the pickup box and the hold in front of the visitor).
   * The caller decides (it knows the product's categories); default false: the card as before.
   */
  eloAllat?: boolean
  /** Hamis: a kartya soha nem ad "Kosarba" gombot, csak "Megnezem"-et (a nem kaphato lap javaslatai: a vevo meg dont). Alapertelmezes: igaz, a kartya, ahogy volt. */
  gyorsKosar?: boolean
}) {
  const { cheapestPrice } = getProductPrice({ product })
  const kep = product.thumbnail ?? product.images?.[0]?.url
  const gyors = eloAllat || !gyorsKosar ? null : gyorsKosarFeltetel(product)
  const keszlet = keszletSor(product, t)
  const marka = product.collection?.title ?? null

  return (
    <div
      // hover (Picasso Mozgas): -4 px, arnyek, a kep x1,04; csokkentett mozgasnal egyik sem (a `motion-reduce` kikapcsol, az idotartam-tokenek is 0-ra esnek)
      className={`group/kartya flex h-full flex-col ${KARTYA} p-3 text-tk-ink transition-[box-shadow,transform] duration-[var(--dur-base)] ease-[var(--ease-out)] hover:-translate-y-1 hover:shadow-[var(--sh-hover)] motion-reduce:hover:translate-y-0`}
      data-testid="a2-kartya"
    >
      <LocalizedClientLink
        href={`/termek/${product.handle}`}
        className="group flex flex-1 flex-col"
      >
        <div className="aspect-[4/3] w-full overflow-hidden bg-white">
          {kep ? (
            <img
              {...getImageProps({
                src: kep,
                alt: product.title ?? "",
                width: 320,
                height: 240,
                sizes: "(min-width: 1024px) 220px, 45vw",
              }).props}
              alt={product.title ?? ""}
              className="h-full w-full object-contain transition-transform duration-500 ease-[var(--ease-out)] group-hover/kartya:scale-[1.04] motion-reduce:group-hover/kartya:scale-100"
              data-testid="a2-kartya-kep"
            />
          ) : null}
        </div>
        {marka ? (
          <p className="mt-2 text-small text-tk-muted">{marka}</p>
        ) : null}
        {/* a cim ket sornyi helyet foglal (Picasso), hogy a kartya-sor ne ugraljon; TELEFONON harmat (a ket oszlopban a nev vege, a kiszereles, kulonben levagodna: Picasso 73134) */}
        <p className="mt-1 line-clamp-2 min-h-[calc(var(--lh-h3)*2em)] text-h3 group-hover:underline max-lg:line-clamp-3 max-lg:min-h-[calc(var(--lh-h3)*3em)]">
          {product.title}
        </p>
        {/* NARROW CARD (390 px, two columns): price and status do not fit on one line, so the status WRAPS under the price instead of hanging out of the card (Picasso 2026-12-28, row 1) */}
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <span
            // a kozos arkomponens sajat, szurke 14 px-es bekezdest rajzol: az ar a kartya-ar token (18 px, tinta, 600), az athuzott regi ar kicsi es halvany marad
            className="font-num text-price-card [&_[data-testid=original-price]]:!text-small [&_[data-testid=original-price]]:!text-tk-muted [&_[data-testid=price]]:![color:inherit] [&_[data-testid=price]]:![font:inherit]"
            data-testid="a2-kartya-ar"
          >
            {cheapestPrice ? <PreviewPrice price={cheapestPrice} /> : null}
          </span>
          <span
            className={`text-small ${keszlet.kaphato ? "text-tk-ok" : "text-tk-muted"}`}
          >
            {keszlet.szoveg}
          </span>
        </div>
      </LocalizedClientLink>
      <div className="mt-3">
        {gyors ? (
          <GyorsKosarGomb
            variantId={gyors.variantId}
            countryCode={countryCode}
            rendelesiMaximum={gyors.rendelesiMaximum}
            felirat={t("cart.add")}
            allapotSzoveg={t("ujKezdolap.addedNamed", {
              name: product.title ?? "",
            })}
            kesz={t("ujKezdolap.inCart")}
            hibaSzoveg={t("ujKezdolap.addFailed")}
            esemeny={termekEsemeny(
              "add_to_cart",
              product,
              product.variants?.find((v) => v.id === gyors.variantId),
              1,
            )}
          />
        ) : (
          <LocalizedClientLink
            href={`/termek/${product.handle}`}
            className={`${BTN_SECONDARY} w-full`}
            data-testid="a2-megnezem"
          >
            {t("ujKezdolap.view")}
          </LocalizedClientLink>
        )}
      </div>
    </div>
  )
}
