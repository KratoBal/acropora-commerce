import { kezdolapTartalom } from "@lib/data/kezdolap-tartalom"
import { localeOf } from "@lib/i18n/locale"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import KezdolapFejlec from "@modules/kezdolap/fejlec"
import { KL_TOKENEK } from "@modules/kezdolap/kl-tokenek"
import { kezdolapAdat } from "@modules/kezdolap/tartalom"
import { KosarAllapotProvider } from "@modules/layout/components/kosar-allapot"
import KosarSziget from "@modules/layout/components/kosar-allapot/kosar-sziget"
import Footer from "@modules/layout/templates/footer"
import { SutyerakSziget } from "@modules/sutyerak/sziget"
import UjFejlec from "@modules/uj-kezdolap/fejlec"

/**
 * A KIRAKAT KERETE: MINDEN PUBLIKUS LAP UGYANAZT A FEJLECET ES LABLECET KAPJA
 * (Balazs, 2026-10-26 07:52 UTC, fo csatorna: "minden aloldalon a kezdolap
 * fejlece es lablece"). A kezdolap (`(kezdolap)`) es a tobbi lap (`(main)`)
 * eddig ket kulon, masolt vazat hasznalt, a (main) a regi (P1b) fejleccel;
 * most mindketto ezt a keretet hivja, hogy a ketto ne csusszon szet megint.
 *
 * A KERET NEM OLVAS SUTIT: a kosar-allapot kliensoldalon jon, a fejlec
 * szovegei ugyanabbol a szerkesztheto, gyorsitotarazott rekordbol (a lappal
 * kozos cimke), a lablec kozos. Ezt a `aruhaz-keret.spec.tsx` meri.
 *
 * A CHECKOUT (`(checkout)`) NEM ITT ALL: annak a sajat, szandekosan szuk
 * fejlece van (Vissza a kosarhoz), de a valodi logoval es ugyanezzel a kozos
 * lablecel (acrobot 49644, 2026-11-13); a teljes fejlecet Balazs donti el.
 */
export default async function AruhazKeret(props: {
  children: React.ReactNode
  countryCode: string
}) {
  const adat = kezdolapAdat(
    await kezdolapTartalom(),
    localeOf(props.countryCode),
  )

  /*
    AZ A V2 FEJLEC MINDEN OLDALON, A KAPCSOLO MOGOTT (acrobot 71799; barracuda 71741): a nyitooldal es a termeklap mar az A v2 fejlecet kapja (`(uj-kezdolap)`), a tobbi publikus oldal ugyanezt, hogy a
    `ACROPORA_A2_AKTIV=true` mellett ne keveredjen a ket fejlec (sotet kek a fooldalon, vilagos a kategorian). Futasidoben olvasva, mint a tobbi A v2 oldal; kapcsolo nelkul a regi fejlec.
    Mindketto UGYANAZT a ket parametert kapja (a szerkesztheto kezdolap-szovegeket es az orszagot), ezert a csere egy sor.
  */
  const Fejlec = a2Aktiv(process.env) ? UjFejlec : KezdolapFejlec

  return (
    <KosarAllapotProvider>
      <div style={KL_TOKENEK}>
        <Fejlec s={adat} countryCode={props.countryCode} />
        <KosarSziget />
        {props.children}
      </div>
      <Footer countryCode={props.countryCode} />
      {/* the shop chat: a client island that draws nothing until the shop says it is on */}
      <SutyerakSziget />
    </KosarAllapotProvider>
  )
}
