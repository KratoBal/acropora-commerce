import type { Metadata } from "next"
import { cookies } from "next/headers"
import { notFound } from "next/navigation"

import { retrieveCustomer } from "@lib/data/customer"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { MEGEROSITO_SUTI, megerositoToken } from "@lib/util/email-megerosites"
import { googleKozegE } from "@lib/util/google-login"
import EmailMegerosites from "@modules/account/components/email-megerosites"

type Props = {
  params: Promise<{ countryCode: string }>
  searchParams: Promise<{ token?: string | string[] }>
}

export const dynamic = "force-dynamic"

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await vevoiForditas(localeOf((await params).countryCode))
  return {
    title: t("account.auth.address.title"),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  }
}

/**
 * THE PAGE OF THE MAILED LINK (task megerositett-cim). OPENING IT WRITES NOTHING, like the Google link's page beside it: mail scanners open
 * links too. It stands outside the shop's frame, so nothing from elsewhere is loaded on a page whose address carries a token. A signed-out
 * reader signs in first; the token then comes back from its cookie.
 */
export default async function EmailMegerositesPage({
  params,
  searchParams,
}: Props) {
  const { countryCode } = await params
  if (!googleKozegE(countryCode)) notFound()
  const token =
    megerositoToken((await searchParams).token) ??
    megerositoToken((await cookies()).get(MEGEROSITO_SUTI)?.value)
  const customer = await retrieveCustomer().catch(() => null)
  return (
    <EmailMegerosites kozeg={countryCode} token={token} belepve={!!customer} />
  )
}
