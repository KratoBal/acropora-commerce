import { Metadata } from "next"

import { ajandekkartyaDizajnok } from "@lib/data/ajandekkartya-dizajnok"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { kirakatDizajnok } from "@lib/util/ajandekkartya-dizajn"
import AjandekkartyaUrlap from "@modules/ajandekkartya/ajandekkartya-urlap"

type Props = { params: Promise<{ countryCode: string }> }

/**
 * AZ AJÁNDÉKKÁRTYA OLDALA (`/hu/ajandekkartya`, kártya fc2b3d19, S4): a vevő itt választja ki a kártyát, és innen a pénztárba
 * megy, szállítás nélkül. TESZT KIRAKAT: nem indexelhető, menü- és lábléc-link nélkül, amíg Balázs az élesítésről nem dönt.
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  const t = await vevoiForditas(localeOf(countryCode))
  return {
    title: t("giftCardPage.title"),
    description: t("giftCardPage.lead"),
    robots: { index: false, follow: true },
  }
}

/* ISR (FE-7), mint a tobbi publikus lap: az urlap a bongeszoben el, a lap a dizajnokat olvassa (publikus lekeres, `gift-card-designs` cimke). */
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

export default async function AjandekkartyaOldal(props: Props) {
  const { countryCode } = await props.params
  const locale = localeOf(countryCode)
  const t = await vevoiForditas(locale)
  const dizajnok = kirakatDizajnok(await ajandekkartyaDizajnok(), locale, t)
  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 small:px-16 small:py-[52px]">
      <h1 className="pb-3 font-kiemelt text-[40px] font-normal leading-[44px] tracking-[-0.01em] text-acr-ink small:text-[58px] small:leading-[62px]">
        {t("giftCardPage.title")}
      </h1>
      <p className="max-w-[720px] pb-8 text-[16px] leading-[26px] text-acr-slate">
        {t("giftCardPage.lead")}
      </p>
      <AjandekkartyaUrlap dizajnok={dizajnok} />
    </div>
  )
}
