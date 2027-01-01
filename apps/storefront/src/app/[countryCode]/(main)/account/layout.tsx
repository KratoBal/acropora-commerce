import { retrieveCustomer } from "@lib/data/customer"
import { emailMegerositesreVar } from "@lib/data/email-megerosites"
// TODO: Re-add Toaster component when needed
import EmailMegerositesSav from "@modules/account/components/email-megerosites/sav"
import AccountLayout from "@modules/account/templates/account-layout"
import { Metadata } from "next"

/**
 * A FIOK (belepes, profil, rendelesek, cimek) NEM INDEXELHETO (S12, nautilus audit 2026-12-16). A robots.txt NEM tiltja (a noindexet a Google csak letoltve
 * latja), tehat a laponkenti meta robots az egyetlen jel. A layout metaadata az alatta levo minden lapra (a parhuzamos utvonalakra is) ervenyes.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default async function AccountPageLayout({
  dashboard,
  login,
}: {
  dashboard?: React.ReactNode
  login?: React.ReactNode
}) {
  const customer = await retrieveCustomer().catch(() => null)

  /*
    BEJELENTKEZES NELKUL a belepo lap a sajat, teljes szelessegu alapjan all
    (P5, 256:3): a fiok kerete (oldalmenu, "Kérdésed van?" sav) csak a
    bejelentkezett vevonek szol.
  */
  if (!customer) return login
  const megerositesreVar = await emailMegerositesreVar()

  return (
    <AccountLayout customer={customer}>
      {megerositesreVar ? <EmailMegerositesSav /> : null}
      {dashboard}
      {/* TODO: Re-add Toaster component when needed */}
    </AccountLayout>
  )
}
