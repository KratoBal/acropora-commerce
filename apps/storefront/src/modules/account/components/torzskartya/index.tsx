import { headers } from "next/headers"

import { retrieveTorzskartya } from "@lib/data/torzskartya"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { telefonPlatform } from "@lib/util/telefon-platform"

import { Torzskartya } from "./torzskartya"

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
    />
  )
}
