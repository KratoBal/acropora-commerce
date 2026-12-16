import { retrieveCustomer } from "@lib/data/customer"
// TODO: Re-add Toaster component when needed
import AccountLayout from "@modules/account/templates/account-layout"
import { Metadata } from "next"

/**
 * A FIOK (belepes, profil, rendelesek, cimek) NEM INDEXELHETO (S12, nautilus audit 2026-12-16). A robots.txt tiltja, de egy mar felfedezett, belinkelt cim
 * a Disallow ellenere bekerulhet az indexbe; a laponkenti meta robots ezt zarja. A layout metaadata az alatta levo minden lapra (a parhuzamos utvonalakra is) ervenyes.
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

  return (
    <AccountLayout customer={customer}>
      {dashboard}
      {/* TODO: Re-add Toaster component when needed */}
    </AccountLayout>
  )
}
