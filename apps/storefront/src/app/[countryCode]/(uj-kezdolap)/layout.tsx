import { Metadata } from "next"

import { getBaseURL } from "@lib/util/env"
import UjKeret from "@modules/uj-kezdolap/keret"

/**
 * AZ A V2 NYITOOLDAL ELRENDEZESE (card e9517f61; acrobot 71375): az uj fejlec es a kozos lablec, KULON, NEM INDEXELT utvonalon (`/uj-kezdolap`), amig Balazs vagy Luca szava a `/`-t at nem
 * kapcsolja. A tobbi publikus lap a regi keretet kapja.
 */
export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
  robots: { index: false, follow: false },
}

export default async function UjKezdolapElrendezes(props: {
  children: React.ReactNode
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  return <UjKeret countryCode={countryCode}>{props.children}</UjKeret>
}
