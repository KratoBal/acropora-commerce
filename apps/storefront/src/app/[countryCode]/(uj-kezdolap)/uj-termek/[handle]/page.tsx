import { Metadata } from "next"
import { notFound } from "next/navigation"

import { listProducts } from "@lib/data/products"
import { getRegion } from "@lib/data/regions"
import { lapCim } from "@lib/seo/oldal-metaadat"
import { decodeHandleParam } from "@lib/util/decode-handle-param"
import { termekLapTorzs } from "@modules/products/templates/termek-lap-torzs"

type Props = {
  params: Promise<{ countryCode: string; handle: string }>
}

/**
 * AZ A V2 TERMEKOLDAL ELONEZETE (card e9517f61; acrobot 71510): KULON, NEM INDEXELT utvonal (`/hu/uj-termek/{handle}`), az A v2 kerettel (az uj fejlec, a kozos lablec), amig Balazs a regi `/termek/{handle}` utat at nem
 * kapcsolja. A regi utvonal es a regi oldal erintetlen. 1. kor: ugyanaz a termeklap-torzs, mint a regin (az osszes logika: kaphatosag, valtozat, kosar, egyedi darab, erkezes), JSON-LD NELKUL (a strukturalt adat a
 * regi cimet allitana sajatjanak); a kovetkezo korok a sorokat es a felso kartyat veszik at az A mockup szerint.
 */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params
  const region = await getRegion(params.countryCode)
  if (!region) notFound()
  const product = await listProducts({
    countryCode: params.countryCode,
    queryParams: { handle: decodeHandleParam(params.handle), fields: "title" },
  }).then(({ response }) => response.products[0])
  return {
    title: product?.title ? lapCim(product.title) : undefined,
    robots: { index: false, follow: false },
  }
}

export const revalidate = 300

export async function generateStaticParams() {
  return []
}

export default async function UjTermekOldal(props: Props) {
  return termekLapTorzs(await props.params, undefined, {
    strukturaltAdat: false,
    arculat: "a2",
  })
}
