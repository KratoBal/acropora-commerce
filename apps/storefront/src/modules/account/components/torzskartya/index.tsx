import { headers } from "next/headers"

import { retrieveTorzskartya } from "@lib/data/torzskartya"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { telefonPlatform } from "@lib/util/telefon-platform"

import { Torzskartya } from "./torzskartya"

/** A Google hivatalos jelvenyei (magyar 251 x 55, angol 199 x 55, `public/images/wallet/` (az `images` alatt, mert a middleware csak a kizart elotagu utakat hagyja el: egy `/wallet/...svg` 307-tel a `/hu/wallet/...` utra megy, es ott a kep eltorik; merve 2026-12-21); forras: developers.google.com/static/wallet/download-assets/add-to-wallet-svg.zip), nyelvenkent. */
const GOOGLE_JELVENY = {
  hu: {
    src: "/images/wallet/hu_add_to_google_wallet_add-wallet-badge.svg",
    szelesseg: 251,
    magassag: 55,
  },
  en: {
    src: "/images/wallet/enUS_add_to_google_wallet_add-wallet-badge.svg",
    szelesseg: 199,
    magassag: 55,
  },
} as const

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
      googleJelveny={GOOGLE_JELVENY[localeOf(countryCode)]}
    />
  )
}
