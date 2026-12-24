import { getImageProps } from "next/image"

import { translator } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import type { TartalomListaElem } from "@lib/data/tartalom"
import { tartalomDatum } from "@lib/util/tartalom-torzs"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import { MIAGOND_CIM } from "@lib/util/mi-a-gond"

import TudastarKartya from "./tudastar-kartya"

/** The way to the troubleshooting guides ("Mi a gond"): until now no page linked to them (test shop walk, 2026-12-24). */
function MiAGondHivatkozas({ className }: { className: string }) {
  return (
    <LocalizedClientLink
      href="/mi-a-gond"
      className={className}
      data-testid="tudastar-mi-a-gond"
    >
      {MIAGOND_CIM} →
    </LocalizedClientLink>
  )
}

/**
 * A TUDASTAR LISTAJA (`/hu/tudastar`, d99794b8): a publikalt cikkek legujabb elol, cimmel, datummal, bevezetoval es (ha van) boritokeppel.
 * Adat nelkul is all: ures lista a szotarbol irt "nincs cikk" sorral, nem torott oldal.
 */
export function TartalomLista({
  cikkek,
  locale = "hu",
  a2 = false,
}: {
  cikkek: TartalomListaElem[]
  locale?: Locale
  /**
   * THE A v2 LOOK (behind `ACROPORA_A2_AKTIV`; the page decides): the home page's article cards in a three-column grid on the A v2 frame's 64 px margin. Same articles, same order, same empty line; only the look.
   * Default false: the list as before.
   */
  a2?: boolean
}) {
  const t = translator(locale)
  if (a2)
    return (
      <div className="bg-acr-shell font-acr-sans">
        <div
          className="mx-auto w-full max-w-[1440px] px-4 py-8 small:px-16"
          data-testid="tudastar-lista"
        >
          <h1
            className="text-[26px] font-bold leading-[34px] text-a2-ink small:text-[30px]"
            data-testid="tudastar-cim"
          >
            {t("knowledge.title")}
          </h1>
          <MiAGondHivatkozas className="mt-3 inline-flex min-h-[44px] items-center text-[15px] font-semibold text-a2-ocean underline underline-offset-2" />
          {cikkek.length === 0 ? (
            <p
              className="mt-4 text-[15px] text-a2-slate"
              data-testid="tudastar-ures"
            >
              {t("knowledge.empty")}
            </p>
          ) : (
            <ul className="mt-6 grid grid-cols-1 gap-4 small:grid-cols-3">
              {cikkek.map((cikk) => (
                <li key={cikk.handle}>
                  <TudastarKartya
                    cikk={cikk}
                    t={t}
                    kartyaTestId="tudastar-cikk"
                    kepTestId="tudastar-cikk-kep"
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    )
  return (
    <div className="min-h-[calc(100vh-64px)] bg-acr-mist py-10 small:py-14">
      <div
        className="content-container flex max-w-[860px] flex-col gap-8"
        data-testid="tudastar-lista"
      >
        <h1 className="text-[30px] font-normal leading-[36px] text-acr-ink small:text-[38px] small:leading-[46px]">
          {t("knowledge.title")}
        </h1>
        <MiAGondHivatkozas className="text-[15px] text-acr-ink underline underline-offset-2" />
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
