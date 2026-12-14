import { getImageProps } from "next/image"

import type { Translate } from "@lib/i18n/dictionary"
import type { TartalomListaElem } from "@lib/data/tartalom"
import { tartalomDatum } from "@lib/util/tartalom-torzs"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

/**
 * THE KNOWLEDGE-BASE ARTICLE CARD OF THE A v2 LOOK (the home page's "Tudástár" row, and the `/tudastar` list behind the switch): the cover image, the date, the title, two lines of the summary, "Elolvasom". ONE component for
 * both, so the list cannot drift from the home page's cards. The test ids are the caller's (the two places keep theirs).
 */
export default function TudastarKartya({
  cikk,
  t,
  kartyaTestId,
  kepTestId,
}: {
  cikk: TartalomListaElem
  t: Translate
  kartyaTestId: string
  kepTestId: string
}) {
  const datum = tartalomDatum(cikk.published_at)
  return (
    <LocalizedClientLink
      href={`/tudastar/${cikk.handle}`}
      className="block overflow-hidden rounded-[4px] border border-a2-line bg-white text-a2-ink hover:border-a2-ocean"
      data-testid={kartyaTestId}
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
            data-testid={kepTestId}
          />
        ) : null}
      </div>
      <div className="space-y-1 p-4">
        {datum ? <p className="text-[12px] text-a2-slate">{datum}</p> : null}
        <p className="text-[17px] font-semibold leading-snug">{cikk.title}</p>
        {cikk.summary ? (
          <p className="line-clamp-2 text-[13px] leading-5 text-[#5a6773]">
            {cikk.summary}
          </p>
        ) : null}
        <p className="pt-1 text-[13px] font-medium text-a2-orange-dark">
          {t("ujKezdolap.blogRead")} ›
        </p>
      </div>
    </LocalizedClientLink>
  )
}
