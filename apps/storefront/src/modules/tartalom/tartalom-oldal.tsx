import { getImageProps } from "next/image"

import type { TartalomOldal } from "@lib/data/tartalom"
import { translator } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import {
  tartalomDatum,
  tartalomTorzs,
  tartalomTorzsOlvashato,
} from "@lib/util/tartalom-torzs"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import Boritokep from "./boritokep"
import { LINK } from "@modules/common/megjelenes"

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
  a2 = false,
}: {
  oldal: TartalomOldal
  locale?: Locale
  /** the A v2 look: ONE reading column (picture and text the same width, no box), a landscape cover, the home page's type; default false: the page as before */
  a2?: boolean
}) {
  const t = translator(locale)
  const torzs = tartalomTorzs(oldal.body_html)
  const datum =
    oldal.kind === "ARTICLE" ? tartalomDatum(oldal.published_at) : null
  if (a2) {
    const olvashato = tartalomTorzsOlvashato(torzs)
    if (olvashato && oldal.kind === "ARTICLE")
      // a h2-atalakitas HID (a szerkeszto valodi cimeket kellene adjon): egy cikkre naplozzuk, mi tortent (Picasso 73346)
      console.info(
        `[tudastar] ${oldal.handle}: ${olvashato.vezeto} vezeto bekezdes, ${olvashato.kozcim} bekezdes lett kozcim`,
      )
    const vissza =
      oldal.kind === "ARTICLE" ? (
        <LocalizedClientLink
          href="/tudastar"
          className={`${LINK} self-start text-small`}
          data-testid="tartalom-vissza"
        >
          {t("knowledge.back")}
        </LocalizedClientLink>
      ) : null
    return (
      <div className="bg-tk-bg font-text text-body text-tk-ink">
        {/* a cim es a kep 880 px-es (a kep "kilog" a szovegbol), a SZOVEG olvasasi szelessegu (~68 karakter, 60-75 a jo; Picasso 73346) */}
        <article
          className="mx-auto flex w-full max-w-[944px] flex-col gap-6 px-4 py-8 small:px-8 small:py-12"
          data-testid="tartalom-oldal"
        >
          {/* the head stands in the TEXT's column (same width, same font size, so `68ch` is the same), its left edge is the body's */}
          <div
            className="mx-auto flex w-full max-w-[68ch] flex-col gap-6 text-[17px] small:text-[18px]"
            data-testid="tartalom-fej"
          >
            {vissza}
            <h1 className="break-words text-h1 text-tk-ink">{oldal.title}</h1>
            {datum ? (
              <p
                className="-mt-3 text-small text-tk-muted"
                data-testid="tartalom-datum"
              >
                {datum}
              </p>
            ) : null}
          </div>
          {oldal.cover_image_url ? (
            <Boritokep
              kep={
                getImageProps({
                  src: oldal.cover_image_url,
                  // a tartalmi kepnek van neve: a kep leirasa, hianyaban a cikk cime (nem ures)
                  alt: oldal.cover_image_alt || oldal.title,
                  width: 880,
                  height: 495,
                  sizes: "(min-width: 1024px) 880px, 100vw",
                  // the article's largest element: asked for first, not lazily (nautilus, 2026-12-28: 4,1 s on a phone)
                  priority: true,
                  fetchPriority: "high",
                }).props
              }
            />
          ) : null}
          {olvashato ? (
            <div
              className="leiras-tartalom mx-auto w-full max-w-[68ch] break-words text-[17px] leading-[28px] text-tk-ink small:text-[18px] small:leading-[29px] [&_.tartalom-bevezeto]:text-[18px] [&_.tartalom-bevezeto]:leading-[28px] small:[&_.tartalom-bevezeto]:text-[19px] small:[&_.tartalom-bevezeto]:leading-[29px] [&_a]:underline [&_a]:decoration-[color:var(--link-underline)] [&_a]:underline-offset-[3px] hover:[&_a]:decoration-tk-accent [&_blockquote]:mb-5 [&_blockquote]:border-l-[3px] [&_blockquote]:border-tk-line [&_blockquote]:pl-4 [&_blockquote]:not-italic [&_h2]:mb-3 [&_h2]:mt-9 [&_h2]:text-h2 [&_h3]:mb-2 [&_h3]:mt-6 [&_h3]:text-h3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-[var(--r-card)] [&_li]:mb-2 [&_ol]:mb-5 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-5 [&_strong]:font-semibold [&_ul]:mb-5 [&_ul]:list-disc [&_ul]:pl-6"
              data-testid="tartalom-torzs"
              dangerouslySetInnerHTML={{ __html: olvashato.html }}
            />
          ) : null}
          {olvashato ? (
            <div
              className="mx-auto w-full max-w-[68ch]"
              data-testid="tartalom-vissza-lent"
            >
              <LocalizedClientLink
                href="/tudastar"
                className={`${LINK} text-small`}
              >
                {t("knowledge.back")}
              </LocalizedClientLink>
            </div>
          ) : null}
        </article>
      </div>
    )
  }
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
              priority: true,
              fetchPriority: "high",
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
