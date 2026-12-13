import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { termekLapTorzs } from "@modules/products/templates/termek-lap-torzs"

type Props = {
  params: Promise<{ countryCode: string; handle: string }>
}

/**
 * AZ A V2 TERMEKOLDAL ELONEZETE (card e9517f61; acrobot 71510): KULON, NEM INDEXELT utvonal (`/hu/uj-termek/{handle}`), az A v2 kerettel (az uj fejlec, a kozos lablec), amig Balazs a regi `/termek/{handle}` utat at nem
 * kapcsolja. A regi utvonal es a regi oldal erintetlen. 1. kor: ugyanaz a termeklap-torzs, mint a regin (az osszes logika: kaphatosag, valtozat, kosar, egyedi darab, erkezes), JSON-LD NELKUL (a strukturalt adat a
 * regi cimet allitana sajatjanak); a kovetkezo korok a sorokat es a felso kartyat veszik at az A mockup szerint.
 */
/*
 * THE OLD PAGE'S OWN METADATA (title, description, Open Graph, and the canonical address, which is the FINAL `/termek/{handle}` one in both
 * states of the A v2 switch). Whether the preview is indexed is the middleware's header, not a meta tag here.
 */
export { generateMetadata } from "../../../(main)/termek/[handle]/page"

export const revalidate = 300

export async function generateStaticParams() {
  return []
}

export default async function UjTermekOldal(props: Props) {
  return termekLapTorzs(await props.params, undefined, {
    // the preview is not indexed, so it carries no structured data; once the switch is on this IS the product page
    strukturaltAdat: a2Aktiv(process.env),
    arculat: "a2",
  })
}
