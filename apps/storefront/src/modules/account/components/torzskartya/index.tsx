import { headers } from "next/headers"

import { retrieveTorzskartya } from "@lib/data/torzskartya"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { telefonPlatform } from "@lib/util/telefon-platform"

import { Torzskartya } from "./torzskartya"

/** A Google hivatalos magyar jelvenye (251 x 55, `public/wallet/`; forras: developers.google.com/static/wallet/download-assets/add-to-wallet-svg.zip). Mas nyelvhez nincs behozva: ott a szoveges gomb. */
const GOOGLE_JELVENY_HU = {
  src: "/wallet/hu_add_to_google_wallet_add-wallet-badge.svg",
  szelesseg: 251,
  magassag: 55,
}

/** A szerver-oldali szakasz: lekeri az allapotot (no-store) es a platformot a fejlecbol, kirajzolja. */
export default async function TorzskartyaSzakasz({
  countryCode,
}: {
  countryCode: string
}) {
  const [allapot, fejlec, t] = await Promise.all([
    retrieveTorzskartya(),
    headers(),
    vevoiForditas(localeOf(countryCode)),
  ])
  return (
    <Torzskartya
      allapot={allapot}
      platform={telefonPlatform(fejlec.get("user-agent"))}
      t={t}
      googleJelveny={localeOf(countryCode) === "hu" ? GOOGLE_JELVENY_HU : null}
    />
  )
}
