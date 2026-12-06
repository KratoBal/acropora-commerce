import { getImageProps } from "next/image"

import type { TartalomOldal } from "@lib/data/tartalom"
import { translator } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import { tartalomDatum, tartalomTorzs } from "@lib/util/tartalom-torzs"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

/**
 * EGY TUDASTAR CIKK VAGY TARTALMI OLDAL (`/hu/tudastar/<cim>`, `/hu/rolunk`, ...; d99794b8). A torzs a tarolt HTML-bol jon, a termekleiras
 * tisztitojan at (`tartalomTorzs`), a `leiras-tartalom` osztalyt viseli (tablazat-sav, lasd a globals.css). A YouTube-helyorzokat a
 * gyoker elrendezes `YoutubeBetolto`-je kattintasra toltik.
 *
 * Az `<h1>` a cim; a torzs sajat cimsorai `h2`-tol kezdodnek (a regi cikkek torzseben nincs `h1`, a kinyero nem is ad ilyet).
 *
 * A `break-words` a torzson es a cimen: a regi cikkekben szokozt nem tartalmazo hashtag-sorok (`#Acroporatengeriakvarisztika#Akvarium`) es
 * kiirt URL-ek allnak, ezek 390 px-en kifutottak a feher dobozbol (merve, Tudastar atvetel 2026-12-05).
 */
export function TartalomOldalSablon({
  oldal,
  locale = "hu",
}: {
  oldal: TartalomOldal
  locale?: Locale
}) {
  const t = translator(locale)
  const torzs = tartalomTorzs(oldal.body_html)
  const datum =
    oldal.kind === "ARTICLE" ? tartalomDatum(oldal.published_at) : null
  return (
    <div className="min-h-[calc(100vh-64px)] bg-acr-mist py-10 small:py-14">
      <article
        className="content-container flex max-w-[760px] flex-col gap-6"
        data-testid="tartalom-oldal"
      >
        {oldal.kind === "ARTICLE" ? (
          <LocalizedClientLink
            href="/tudastar"
            className="text-[13px] text-acr-slate underline"
            data-testid="tartalom-vissza"
          >
            {t("knowledge.back")}
          </LocalizedClientLink>
        ) : null}
        <h1 className="break-words text-[30px] font-normal leading-[36px] text-acr-ink small:text-[38px] small:leading-[46px]">
          {oldal.title}
        </h1>
        {datum ? (
          <p
            className="text-[13px] text-acr-slate"
            data-testid="tartalom-datum"
          >
            {datum}
          </p>
        ) : null}
        {oldal.cover_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>), so the image is optimised
          <img
            {...getImageProps({
              src: oldal.cover_image_url,
              alt: oldal.cover_image_alt ?? "",
              width: 760,
              height: 428,
              sizes: "(min-width: 1024px) 760px, 100vw",
            }).props}
            className="h-auto w-full"
            data-testid="tartalom-boritokep"
          />
        ) : null}
        {torzs ? (
          <div
            className="leiras-tartalom break-words bg-acr-white px-5 py-6 text-[16px] leading-[26px] text-acr-ink small:px-8 small:py-8 [&_a]:underline [&_h2]:mb-3 [&_h2]:mt-6 [&_h2]:text-[24px] [&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-[19px] [&_img]:h-auto [&_img]:max-w-full [&_li]:mb-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-4 [&_table]:block [&_table]:overflow-x-auto [&_ul]:list-disc [&_ul]:pl-5"
            data-testid="tartalom-torzs"
            dangerouslySetInnerHTML={{ __html: torzs }}
          />
        ) : null}
      </article>
    </div>
  )
}
