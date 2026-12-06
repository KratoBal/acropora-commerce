import { getImageProps } from "next/image"

import { translator } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import type { TartalomListaElem } from "@lib/data/tartalom"
import { tartalomDatum } from "@lib/util/tartalom-torzs"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

/**
 * A TUDASTAR LISTAJA (`/hu/tudastar`, d99794b8): a publikalt cikkek legujabb elol, cimmel, datummal, bevezetoval es (ha van) boritokeppel.
 * Adat nelkul is all: ures lista a szotarbol irt "nincs cikk" sorral, nem torott oldal.
 */
export function TartalomLista({
  cikkek,
  locale = "hu",
}: {
  cikkek: TartalomListaElem[]
  locale?: Locale
}) {
  const t = translator(locale)
  return (
    <div className="min-h-[calc(100vh-64px)] bg-acr-mist py-10 small:py-14">
      <div
        className="content-container flex max-w-[860px] flex-col gap-8"
        data-testid="tudastar-lista"
      >
        <h1 className="text-[30px] font-normal leading-[36px] text-acr-ink small:text-[38px] small:leading-[46px]">
          {t("knowledge.title")}
        </h1>
        {cikkek.length === 0 ? (
          <p className="text-[15px] text-acr-slate" data-testid="tudastar-ures">
            {t("knowledge.empty")}
          </p>
        ) : (
          <ul className="flex flex-col gap-6">
            {cikkek.map((cikk) => {
              const datum = tartalomDatum(cikk.published_at)
              return (
                <li
                  key={cikk.handle}
                  className="border border-acr-line bg-acr-white"
                  data-testid="tudastar-cikk"
                >
                  <LocalizedClientLink
                    href={`/tudastar/${cikk.handle}`}
                    className="flex flex-col gap-4 px-5 py-5 small:flex-row small:px-6"
                  >
                    {cikk.cover_image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>), so the image is optimised
                      <img
                        {...getImageProps({
                          src: cikk.cover_image_url,
                          alt: cikk.cover_image_alt ?? "",
                          width: 240,
                          height: 160,
                          sizes: "(min-width: 1024px) 240px, 100vw",
                        }).props}
                        loading="lazy"
                        className="h-[160px] w-full shrink-0 object-cover small:w-[240px]"
                        data-testid="tudastar-cikk-kep"
                      />
                    ) : null}
                    <span className="flex min-w-0 flex-col gap-2 break-words">
                      <span className="text-[22px] leading-[28px] text-acr-ink">
                        {cikk.title}
                      </span>
                      {datum ? (
                        <span className="text-[13px] text-acr-slate">
                          {datum}
                        </span>
                      ) : null}
                      {cikk.summary ? (
                        <span className="text-[15px] text-acr-ink">
                          {cikk.summary}
                        </span>
                      ) : null}
                    </span>
                  </LocalizedClientLink>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
