import { notFound, redirect } from "next/navigation"

import { retrieveCustomer } from "@lib/data/customer"
import { visszaUt } from "@lib/util/belepes-vissza"

// a `?vissza=` miatt searchParams-ot olvaso lap (isr-lapok.spec.ts)
export const dynamic = "force-dynamic"

/**
 * A FIOK NYITOLAPJA A RENDELESEKRE VISZ (P5, 4. pont). A rendelesek kerete
 * (249:3) a menut "Áttekintés"-sel kezdi a rendelesek helyen, a regi
 * attekinto lapnak nincs kerete. Bejelentkezes nelkul ez a lap nem fut: a
 * fiok layoutja akkor a belepo lapot adja.
 *
 * AKI A KOSARBOL LEPETT BE, a kosarba megy vissza (`?vissza=kosar`, kartya 125456f5): a jelszavas belepes, a regisztracio es
 * a Google-ut is ezen a lapon er veget.
 */
export default async function AccountStart(props: {
  params: Promise<{ countryCode: string }>
  searchParams?: Promise<{ vissza?: string | string[] }>
}) {
  const { countryCode } = await props.params
  const customer = await retrieveCustomer().catch(() => null)

  if (!customer) {
    notFound()
  }

  const vissza = visszaUt((await props.searchParams)?.vissza)

  redirect(`/${countryCode}${vissza ?? "/account/orders"}`)
}
