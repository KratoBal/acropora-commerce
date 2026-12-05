import { Metadata } from "next"

import { tartalomLap, tartalomMetaadat } from "@modules/tartalom/tartalom-lap"

type Props = { params: Promise<{ countryCode: string }> }

/** A `/hu/szolgaltatasok` ALLANDO OLDAL (d99794b8, a regi bolt oldala). A szoveg a `content-page` modulbol jon, a handle rogzitett. */
const HANDLE = "szolgaltatasok"

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  return tartalomMetaadat(countryCode, HANDLE, "PAGE")
}

/* ISR: igeny szerint epul, 300 mp-ig tarolt. */
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

export default async function SzolgaltatasokOldal(props: Props) {
  const { countryCode } = await props.params
  return tartalomLap(countryCode, HANDLE, "PAGE")
}
