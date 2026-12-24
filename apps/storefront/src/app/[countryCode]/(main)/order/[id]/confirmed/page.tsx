import { getRendelesMegtekintes } from "@lib/data/cookies"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { retrieveCustomer } from "@lib/data/customer"
import { retrieveOrder } from "@lib/data/orders"
import { rendelesEsemeny } from "@lib/util/merokod-tetelek"
import { MerokodVasarlas } from "@modules/suti/merokod-kibocsatok"
import {
  megtekintesEngedelyezett,
  sutiPar,
} from "@lib/util/rendeles-megtekintes"
import { kapcsoltRendeles } from "@lib/util/rendelesek"
import OrderCompletedMinimal from "@modules/order/templates/order-completed-minimal"
import OrderCompletedTemplate from "@modules/order/templates/order-completed-template"
import { localeOf } from "@lib/i18n/locale"
import { hibaAllapota } from "@lib/util/kedvezmeny-uzenet"
import { Metadata } from "next"
import { notFound } from "next/navigation"

type Props = {
  params: Promise<{ countryCode: string; id: string }>
}

/** A lap címe és leírása a lap nyelvén (szótár-kulcsok). */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  const t = await vevoiForditas(localeOf(countryCode))
  return {
    title: t("orderConfirmed.metaTitle"),
    description: t("orderConfirmed.metaDescription"),
    // B56: a vevő rendelése, az azonosító a címben áll: ne kerüljön keresőbe
    robots: { index: false, follow: false },
  }
}

export default async function OrderConfirmedPage(props: Props) {
  const params = await props.params
  const { countryCode } = params
  // A hatter 404-et ad annak, aki nem tulajdonos es nincs alairt sutije (audit
  // A6b), es ugyanazt egy nem letezo rendelesre is: mindkettonek 404 jar (a
  // bolt-bejaras 10. hibaja, 2026-12-24: nem letezo rendelesre a koszono oldal
  // jott), tehat az oldal tovabbra sem arulja el, melyik azonosito letezik.
  const order = await retrieveOrder(params.id).catch((hiba) => {
    if (hibaAllapota(hiba) === 404) notFound()
    return null
  })

  // Nem 404, hanem a hatter nem valaszolt: aki most fizetett, ne "nincs ilyen
  // oldal"-t kapjon. Marad a szamtalan minimalis oldal.
  if (!order) {
    return <OrderCompletedMinimal displayId={null} countryCode={countryCode} />
  }

  // A LAP NEM MUTATJA A SZEMELYES ADATOKAT (nev, cim, telefon, e-mail) CSAK
  // AZ AZONOSITO BIRTOKABAN (audit P1/5): a leadaskor kapott alairt suti
  // nevezi meg a rendelest, vagy a bejelentkezett vevo a rendeles tulajdonosa.
  // A hatter ugyanezt ellenorzi (audit A6b, order-read-guard.ts): a rendelest
  // csak a tulajdonosnak vagy ennek a sutinek az ertekevel adja ki. Ez a lap
  // masodik vedovonal, es a hatter 404-et nem kulonbozteti meg itt.
  const suti = await getRendelesMegtekintes()
  const vevo = await retrieveCustomer().catch(() => null)
  const sajat = (rendeles: { id: string; customer_id?: string | null }) =>
    megtekintesEngedelyezett(suti, rendeles.id) ||
    (!!vevo?.id && rendeles.customer_id === vevo.id)

  if (!sajat(order)) {
    return (
      <OrderCompletedMinimal
        displayId={order.display_id}
        countryCode={countryCode}
      />
    )
  }

  // P4-2: egy vegyes kosár két rendelés lett; a visszaigazolás megnevezi a párt.
  // A pár is csak akkor, ha az is a látogatóé. A metadata-kulcs a háttérből ma
  // nem jön vissza (kártya d0d177a6, `sutiPar`): ilyenkor a leadáskor kapott
  // aláírt süti nevezi meg a párt.
  const par = kapcsoltRendeles(order.metadata) ?? sutiPar(suti, order.id)
  const talaltPar = par ? await retrieveOrder(par.id).catch(() => null) : null
  const parRendeles = talaltPar && sajat(talaltPar) ? talaltPar : null

  return (
    <>
      {/* purchase: one event per order shown (a mixed cart has two); the measurement gate sends it once per order (modules/suti/merokodok.tsx) */}
      <MerokodVasarlas esemeny={rendelesEsemeny(order)} />
      {parRendeles ? (
        <MerokodVasarlas esemeny={rendelesEsemeny(parRendeles)} />
      ) : null}
      <OrderCompletedTemplate
        order={order}
        par={parRendeles}
        parBolti={par?.bolti ?? false}
        countryCode={countryCode}
        vendeg={!vevo}
      />
    </>
  )
}
