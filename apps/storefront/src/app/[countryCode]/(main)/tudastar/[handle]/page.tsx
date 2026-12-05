import { Metadata } from "next"

import { tartalomLap, tartalomMetaadat } from "@modules/tartalom/tartalom-lap"

type Props = { params: Promise<{ handle: string; countryCode: string }> }

/** EGY TUDASTAR CIKK (`/hu/tudastar/<cim>`, d99794b8). A kozos resz a `modules/tartalom/tartalom-lap.tsx`-ben all. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode, handle } = await props.params
  return tartalomMetaadat(countryCode, handle, "ARTICLE")
}

/* ISR: igeny szerint epul, 300 mp-ig tarolt; egy ujonnan betoltott cikk legkesobb ennyi ido mulva latszik. */
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

export default async function TudastarCikk(props: Props) {
  const { countryCode, handle } = await props.params
  return tartalomLap(countryCode, handle, "ARTICLE")
}
