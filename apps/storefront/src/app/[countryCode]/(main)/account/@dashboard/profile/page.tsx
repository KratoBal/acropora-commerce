import { Metadata } from "next"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import { notFound } from "next/navigation"

import { retrieveCustomer } from "@lib/data/customer"
import { STORE_NAME } from "@lib/store"
import { MobilKijelentkezes } from "@modules/account/components/fiok-menu"
import HusegpontokSzakasz from "@modules/account/components/husegpontok"
import ProfilUrlap from "@modules/account/components/profil-urlap"
import TorzskartyaSzakasz from "@modules/account/components/torzskartya"

type Props = { params: Promise<{ countryCode: string }> }

// the page's title and description follow its language (`hu`, `en-hu`)
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  const t = await vevoiForditas(localeOf(countryCode))
  return {
    title: t("account.profile.metaTitle"),
    description: t("account.profile.metaDescription", { store: STORE_NAME }),
  }
}

export default async function Profile(props: Props) {
  const { countryCode } = await props.params
  const customer = await retrieveCustomer()

  if (!customer) {
    notFound()
  }

  return (
    <div className="flex flex-col gap-6">
      <HusegpontokSzakasz countryCode={countryCode} />
      <TorzskartyaSzakasz countryCode={countryCode} />
      <ProfilUrlap customer={customer} />
      <MobilKijelentkezes />
    </div>
  )
}
