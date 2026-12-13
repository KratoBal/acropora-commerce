import { getImageProps } from "next/image"

import { tartalomLista, type TartalomListaElem } from "@lib/data/tartalom"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { tartalomDatum, tartalomNyelvE } from "@lib/util/tartalom-torzs"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import { legfrissebbCikkek } from "./cikkek"

/**
 * A NYITOOLDAL "TUDASTAR" BLOKKJA (A v2: a mockup "Blog"-ja; a boltban ez a szekcio a Tudastar, `/hu/tudastar`, ezert ez a felirat): a legfrissebb harom cikk, kep, cim, datum, bevezeto. A cikkek a bolt
 * sajat `content-pages` listajabol jonnek (a regi bolt blogja ide koltozott), nincs minta es nincs uj lista. A Tudastar csak magyarul letezik: az angol oldalon a blokk nincs. Ha a lekeres
 * most nem sikerul, vagy nincs publikalt cikk, a blokk NEM jelenik meg (a nyitooldal nem all le egy atmeneti hibatol).
 */
export default async function Blog({ countryCode }: { countryCode: string }) {
  if (!tartalomNyelvE(countryCode)) return null
  let lista: TartalomListaElem[] = []
  try {
    lista = await tartalomLista("ARTICLE")
  } catch (hiba) {
    console.error("[uj-kezdolap] a Tudástár cikkei most nem érhetők el:", hiba)
    return null
  }
  const cikkek = legfrissebbCikkek(lista)
  if (cikkek.length === 0) return null
  const t = translator(localeOf(countryCode))
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-blog"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[22px] font-semibold text-[#1b2733]">
          {t("knowledge.title")}
          <span className="ml-3 text-[13px] font-normal text-[#6b7885]">
            {t("ujKezdolap.blogHint")}
          </span>
        </h2>
        <LocalizedClientLink
          href="/tudastar"
          className="text-[13px] font-medium text-[#c4571f]"
        >
          {t("ujKezdolap.blogAll")} →
        </LocalizedClientLink>
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-4 small:grid-cols-3">
        {cikkek.map((cikk) => {
          const datum = tartalomDatum(cikk.published_at)
          return (
            <li key={cikk.handle}>
              <LocalizedClientLink
                href={`/tudastar/${cikk.handle}`}
                className="block overflow-hidden rounded-[4px] border border-[#dfe5ea] bg-white text-[#1b2733] hover:border-[#17426a]"
                data-testid="uj-blog-cikk"
              >
                <div className="aspect-[16/9] w-full bg-[#e9eef2]">
                  {cikk.cover_image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>)
                    <img
                      {...getImageProps({
                        src: cikk.cover_image_url,
                        alt: cikk.cover_image_alt ?? "",
                        width: 480,
                        height: 270,
                        sizes: "(min-width: 1024px) 33vw, 100vw",
                      }).props}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      data-testid="uj-blog-kep"
                    />
                  ) : null}
                </div>
                <div className="space-y-1 p-4">
                  {datum ? (
                    <p className="text-[12px] text-[#6b7885]">{datum}</p>
                  ) : null}
                  <p className="text-[17px] font-semibold leading-snug">
                    {cikk.title}
                  </p>
                  {cikk.summary ? (
                    <p className="line-clamp-2 text-[13px] leading-5 text-[#5a6773]">
                      {cikk.summary}
                    </p>
                  ) : null}
                  <p className="pt-1 text-[13px] font-medium text-[#c4571f]">
                    {t("ujKezdolap.blogRead")} ›
                  </p>
                </div>
              </LocalizedClientLink>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
