import { pontEgyenleg } from "@lib/data/husegpont"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"

import { Husegpontok } from "./husegpontok"

/** The server side: asks the shop for the balance and draws the card; nobody signed in, no card. */
export default async function HusegpontokSzakasz({
  countryCode,
}: {
  countryCode: string
}) {
  const [egyenleg, t] = await Promise.all([
    pontEgyenleg(),
    vevoiForditas(localeOf(countryCode)),
  ])
  return egyenleg ? <Husegpontok egyenleg={egyenleg} t={t} /> : null
}
