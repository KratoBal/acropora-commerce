import type { KezdolapTartalom } from "@modules/kezdolap/tartalom"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { kepAttributumok } from "@lib/util/optimalizalt-kep"

import { KARTYA, LINK } from "@modules/common/megjelenes"

import { facebookCim, frissPosztok } from "./posztok"

/**
 * THE "FRISS A BOLTBOL" ROW OF THE A v2 HOMEPAGE (card cac48419): the newest Facebook posts of the shop (the OS projects them into the homepage
 * record), each a picture with its text excerpt and day, opening on Facebook in a new tab. The row is absent when there is no post (no empty
 * heading). The page link comes from the footer's social address the OS edits, when it is a Facebook address.
 */
export default async function FrissABoltbol({
  countryCode,
  tartalom,
}: {
  countryCode: string
  tartalom: KezdolapTartalom | null
}) {
  const posztok = frissPosztok(tartalom?.fresh_posts)
  if (posztok.length === 0) return null
  const locale = localeOf(countryCode)
  const t = await vevoiForditas(locale)
  const oldal = facebookCim(tartalom?.footer?.social?.facebook)
  const nap = (iso: string) =>
    new Date(iso).toLocaleDateString(locale === "hu" ? "hu-HU" : "en-GB", {
      timeZone: "Europe/Budapest",
      year: "numeric",
      month: "long",
      day: "numeric",
    })
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-friss-a-boltbol"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-text text-h2 text-tk-ink">
          {t("ujKezdolap.freshTitle")}
          <span className="ml-3 font-text text-small font-normal text-tk-muted">
            {t("ujKezdolap.freshHint")}
          </span>
        </h2>
        {oldal ? (
          <a
            href={oldal}
            target="_blank"
            rel="noopener noreferrer"
            className={`${LINK} font-text text-small`}
            data-testid="uj-friss-oldal"
          >
            {t("ujKezdolap.freshAll")} →
          </a>
        ) : null}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-6">
        {posztok.map((poszt) => (
          <li key={poszt.url}>
            <a
              href={poszt.url}
              target="_blank"
              rel="noopener noreferrer"
              // ugyanaz a kartya-szerep, mint a szomszed sorok kartyai (Picasso Megjelenes): 10 px, finom arnyek, hoverre emelkedik; csokkentett mozgasnal nem
              className={`${KARTYA} group block h-full p-3 text-tk-ink transition-[box-shadow,transform] duration-[var(--dur-base)] ease-[var(--ease-out)] hover:-translate-y-1 hover:shadow-[var(--sh-hover)] motion-reduce:hover:translate-y-0`}
              data-testid="uj-friss-poszt"
            >
              <div className="aspect-[4/3] w-full overflow-hidden rounded-[var(--r-btn)] bg-tk-bg">
                {/* eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps when the address is the shop's own /static/ image; the OS article images stay as they are */}
                <img
                  {...kepAttributumok({
                    src: poszt.image_url,
                    alt: "",
                    width: 400,
                    height: 300,
                    // ugyanaz a ket-hat oszlopos racs, mint a Valogattuk soron (T11)
                    sizes:
                      "(min-width: 1440px) 200px, (min-width: 1024px) calc((100vw - 188px) / 6), calc(50vw - 40px)",
                  })}
                  alt=""
                  className="h-full w-full object-cover transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.04] motion-reduce:group-hover:scale-100"
                />
              </div>
              <p className="mt-2 font-text text-small text-tk-muted">
                {nap(poszt.published_at)}
              </p>
              {poszt.text ? (
                <p className="mt-1 line-clamp-3 font-text text-body group-hover:underline">
                  {poszt.text}
                </p>
              ) : null}
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
