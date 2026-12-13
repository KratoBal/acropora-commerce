import type { KezdolapTartalom } from "@modules/kezdolap/tartalom"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"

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
        <h2 className="text-[22px] font-semibold text-[#1b2733]">
          {t("ujKezdolap.freshTitle")}
          <span className="ml-3 text-[13px] font-normal text-[#6b7885]">
            {t("ujKezdolap.freshHint")}
          </span>
        </h2>
        {oldal ? (
          <a
            href={oldal}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] font-medium text-[#c4571f]"
            data-testid="uj-friss-oldal"
          >
            {t("ujKezdolap.freshAll")} →
          </a>
        ) : null}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-3 large:grid-cols-6">
        {posztok.map((poszt) => (
          <li key={poszt.url}>
            <a
              href={poszt.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group block h-full rounded-[4px] border border-[#dfe5ea] bg-white p-3 text-[#1b2733]"
              data-testid="uj-friss-poszt"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#eef1f4]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={poszt.image_url}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
              <p className="mt-2 text-[12px] text-[#6b7885]">
                {nap(poszt.published_at)}
              </p>
              {poszt.text ? (
                <p className="mt-1 line-clamp-3 text-[14px] leading-5 group-hover:underline">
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
