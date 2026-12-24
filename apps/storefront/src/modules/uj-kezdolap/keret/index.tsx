import { kezdolapTartalom } from "@lib/data/kezdolap-tartalom"
import { localeOf } from "@lib/i18n/locale"
import { KL_TOKENEK } from "@modules/kezdolap/kl-tokenek"
import { kezdolapAdat } from "@modules/kezdolap/tartalom"
import { KosarAllapotProvider } from "@modules/layout/components/kosar-allapot"
import KosarSziget from "@modules/layout/components/kosar-allapot/kosar-sziget"
import Footer from "@modules/layout/templates/footer"
import { SutyerakSziget } from "@modules/sutyerak/sziget"
import UjFejlec from "@modules/uj-kezdolap/fejlec"

/**
 * AZ A V2 NYITOOLDAL KERETE (card e9517f61): az uj fejlec es a KOZOS lablec. Ugyanazt a szerkesztheto, gyorsitotarazott rekordot olvassa, mint a `AruhazKeret`, es ugyanugy nem olvas
 * sutit (a kosar-allapot kliensoldalon jon). A tobbi publikus lap tovabbra is a regi keretet kapja, amig a `/` at nem kapcsol.
 */
export default async function UjKeret(props: {
  children: React.ReactNode
  countryCode: string
}) {
  const adat = kezdolapAdat(
    await kezdolapTartalom(),
    localeOf(props.countryCode),
  )

  return (
    <KosarAllapotProvider>
      <div style={KL_TOKENEK}>
        <UjFejlec s={adat} countryCode={props.countryCode} />
        <KosarSziget />
        {props.children}
      </div>
      <Footer countryCode={props.countryCode} />
      {/* the shop chat: a client island that draws nothing until the shop says it is on */}
      <SutyerakSziget />
    </KosarAllapotProvider>
  )
}
