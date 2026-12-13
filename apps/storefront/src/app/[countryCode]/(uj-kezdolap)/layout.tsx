import { Metadata } from "next"

import { getBaseURL } from "@lib/util/env"
import UjKeret from "@modules/uj-kezdolap/keret"

/**
 * AZ A V2 NYITOOLDAL ELRENDEZESE (card e9517f61; acrobot 71375): az uj fejlec es a kozos lablec, KULON, NEM INDEXELT utvonalon (`/uj-kezdolap`), amig Balazs vagy Luca szava a `/`-t at nem
 * kapcsolja. A tobbi publikus lap a regi keretet kapja.
 */
/*
 * NO `robots` HERE, and that is the point of the A v2 switch (lib/util/a2-kapcsolo.ts): a meta `noindex` in this layout would stay in the
 * cached HTML after the switch. The preview's `noindex, nofollow` is the middleware's `X-Robots-Tag` header, set only while the switch is off.
 */
export const metadata: Metadata = {
  metadataBase: new URL(getBaseURL()),
}

export default async function UjKezdolapElrendezes(props: {
  children: React.ReactNode
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  return <UjKeret countryCode={countryCode}>{props.children}</UjKeret>
}
