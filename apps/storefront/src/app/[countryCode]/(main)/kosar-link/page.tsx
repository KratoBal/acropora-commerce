import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import KosarLink from "@modules/kosar-link"
import { Metadata } from "next"

type Props = { params: Promise<{ countryCode: string }> }

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  return {
    title: (await vevoiForditas(localeOf(countryCode)))("phoneCart.pageTitle"),
    // a link a vevo levelebol jon: ne keruljon keresobe, es a cim ne menjen tovabb hivatkozokent
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  }
}

export const revalidate = 300

// statikus keret (a token a bongeszoben olvasodik): ISR, mint a tobbi publikus lap
export async function generateStaticParams() {
  return []
}

export default async function KosarLinkPage(props: Props) {
  const { countryCode } = await props.params
  return <KosarLink countryCode={countryCode} />
}
