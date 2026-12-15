import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"

import { googleMegerosit } from "@lib/data/google-login"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { googleKozegE, googleLinkCimzett } from "@lib/util/google-login"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_PRIMARY, KARTYA, LINK } from "@modules/common/megjelenes"

// a token az URL-ben van: se kereso, se hivatkozo-fejlec (a lap nem tolt kulso eroforrast, de a fejlec igy is zart)
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
}

type Props = {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ token?: string | string[] }>
}

/**
 * A MEGEROSITO LINK OLDALA (card 28d69de0; barracuda 73561). A levelben allo link ide visz, es ez a lap CSAK MEGJELENIT: a GET semmit nem ir. A fiok-osszekotes a gomb POST-jara tortenik (`googleMegerosit`, szerver-muvelet), mert a
 * levelezo rendszerek link-ellenorzoi (Safe Links, ceges szurok, virusirtok) a levelben kapott linkeket kezbesiteskor maguk is megnyitjak, ember nelkul: ha a megnyitas maga a muvelet, egy idegen Google-identitas a vevo fiokjahoz
 * kotodne. A cim a token torzsebol csak KIIRASRA jon (az alairast a backend ellenorzi a POST-nal).
 */
export default async function GoogleMegerosites({
  params,
  searchParams,
}: Props) {
  const { countryCode } = await params
  if (!googleKozegE(countryCode)) notFound()
  const { token: nyers } = await searchParams
  const token = typeof nyers === "string" ? nyers : null
  if (!token || token.length > 2000)
    redirect(`/${countryCode}/account?google=ervenytelen`)
  const t = await vevoiForditas(localeOf(countryCode))
  const email = googleLinkCimzett(token)
  return (
    <div className="bg-tk-bg px-4 pb-10 pt-6 font-text text-body text-tk-ink small:py-16">
      <div className="mx-auto flex w-full justify-center">
        <div
          className={`${KARTYA} flex w-full flex-col gap-4 p-6 small:max-w-[520px] small:p-10`}
          data-testid="google-megerosites"
        >
          <h1 className="text-h1 text-tk-ink">
            {t("account.auth.google.confirmTitle")}
          </h1>
          <p data-testid="google-megerosites-kerdes">
            {email
              ? t("account.auth.google.confirmQuestion", { email })
              : t("account.auth.google.confirmQuestionNoAddress")}
          </p>
          <p className="text-small text-tk-muted">
            {t("account.auth.google.confirmNote")}
          </p>
          <form action={googleMegerosit} className="flex flex-col gap-3">
            <input type="hidden" name="kozeg" value={countryCode} />
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className={`${BTN_PRIMARY} w-full`}
              data-testid="google-megerosites-gomb"
            >
              {t("account.auth.google.confirmButton")}
            </button>
          </form>
          <LocalizedClientLink
            href="/account"
            className={`${LINK} self-start`}
            data-testid="google-megerosites-kihagy"
          >
            {t("account.auth.google.confirmSkip")}
          </LocalizedClientLink>
        </div>
      </div>
    </div>
  )
}
