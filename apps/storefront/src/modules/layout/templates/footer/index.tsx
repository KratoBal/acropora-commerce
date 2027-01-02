import { kezdolapTartalom } from "@lib/data/kezdolap-tartalom"
import { shippingLinesOfClass } from "@lib/data/product-shipping"
import { localeOf } from "@lib/i18n/locale"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"

import { lablecAdat } from "./lablec-adat"
import { LablecKeret } from "./lablec-keret"

export default async function Footer({
  countryCode,
  szukitett = false,
}: {
  /** A lap elso utvonal-szegmense: ebbol jon a nyelv (`hu`, `en-hu`). */
  countryCode: string
  /** A penztar szukitett lablece (csak az A v2-ben; lasd a `LablecKeret`-et). */
  szukitett?: boolean
}) {
  /*
    A SZERKESZTHETO LABLEC (nautilus 36013): a bemutatkozas, az oszlopok, a
    kozossegi cimek es az also sor az OS-bol jon, a kezdolap gyorsitotarazott
    rekordjabol (ugyanaz a lekeres es cimke, mint a fejlece). Szerkesztes
    nelkul a lablec a regi bolt lablecenek szerkezete (kirakat-lablec-kep).

    A KOLLEKCIOK OSZLOPA 2026-10-27 OTA NINCS (a referencia-kepen nincs), ezert
    a lablec a gyujtemenyeket sem kerdezi le.
  */
  const locale = localeOf(countryCode)
  const lablec = lablecAdat(await kezdolapTartalom(), locale)
  // the shop sends only the lines it offers; failure or no answer means no MPL logo
  const mpl = ((await shippingLinesOfClass("NORMAL")) ?? []).some((sor) =>
    sor.role.startsWith("MPL_"),
  )

  return (
    <LablecKeret
      lablec={lablec}
      locale={locale}
      t={await vevoiForditas(locale)}
      // az A v2 megjelenes a kapcsolo mogott, futasidoben olvasva (a regi oldalak es a penztar valtozatlan marad kapcsolo nelkul)
      a2={a2Aktiv(process.env)}
      szukitett={szukitett}
      mpl={mpl}
    />
  )
}
