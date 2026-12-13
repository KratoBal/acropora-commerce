import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"

import {
  bemutatoKep,
  legutobbiVideok,
  videoCim,
  YOUTUBE_CSATORNA_CIM,
} from "./videok"

/**
 * THE YOUTUBE ROW OF THE A v2 HOMEPAGE (card e9517f61): the channel's newest videos from its public feed, each a thumbnail with its title, opening on YouTube in a new tab. The row is absent when the feed gives nothing
 * (no empty heading, no placeholder). The links are external (`rel="noopener noreferrer"`); the thumbnails load from `i.ytimg.com`, which the content-security report policy lists.
 */
export default async function YoutubeSor({
  countryCode,
}: {
  countryCode: string
}) {
  const videok = await legutobbiVideok()
  if (videok.length === 0) return null
  const locale = localeOf(countryCode)
  const t = await vevoiForditas(locale)
  const nap = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString(
      locale === "hu" ? "hu-HU" : "en-GB",
      { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" },
    )
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-youtube"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[22px] font-semibold text-[#1b2733]">
          {t("ujKezdolap.youtubeTitle")}
        </h2>
        <a
          href={YOUTUBE_CSATORNA_CIM}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[13px] font-medium text-[#c4571f]"
        >
          {t("ujKezdolap.youtubeAll")} →
        </a>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-4">
        {videok.map((video) => (
          <li key={video.id} className="flex">
            <a
              href={videoCim(video.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex h-full w-full flex-col rounded-[4px] border border-[#dfe5ea] bg-white p-3 text-[#1b2733]"
              data-testid="uj-youtube-video"
            >
              <div className="aspect-video w-full overflow-hidden bg-[#0f2a44]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={bemutatoKep(video.id)}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </div>
              <p className="mt-2 line-clamp-2 min-h-10 text-[14px] font-medium leading-5 group-hover:underline">
                {video.title}
              </p>
              <p className="mt-auto pt-1 text-[12px] text-[#6b7885]">
                {nap(video.published)}
              </p>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
