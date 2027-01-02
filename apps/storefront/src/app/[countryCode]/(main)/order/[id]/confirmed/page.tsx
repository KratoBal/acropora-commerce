import { getRendelesMegtekintes } from "@lib/data/cookies"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { retrieveCustomer } from "@lib/data/customer"
import { retrieveOrder } from "@lib/data/orders"
import { retrieveModSzovegKulcsok } from "@lib/data/mod-nevek"
import { modNevekANyelven } from "@lib/util/mod-nevek"
import { retrievePickupState } from "@lib/data/bolti-resz"
import type { BoltiResz } from "@lib/util/bolti-resz"
import { rendelesEsemeny } from "@lib/util/merokod-tetelek"
import { MerokodVasarlas } from "@modules/suti/merokod-kibocsatok"
import {
  megtekintesEngedelyezett,
  sutiPar,
} from "@lib/util/rendeles-megtekintes"
import { kapcsoltRendeles } from "@lib/util/rendelesek"
import OrderNotShown from "@modules/order/templates/order-not-shown"
import OrderCompletedTemplate from "@modules/order/templates/order-completed-template"
import { localeOf } from "@lib/i18n/locale"
import { Metadata } from "next"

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
  const order = await retrieveOrder(params.id).catch(() => null)

  // A LAP NEM MUTATJA A RENDELEST CSAK AZ AZONOSITO BIRTOKABAN (audit P1/5): a
  // leadaskor kapott alairt suti nevezi meg, vagy a bejelentkezett vevo a
  // tulajdonosa. A hatter ugyanezt ellenorzi (audit A6b, order-read-guard.ts),
  // es 404-et ad az idegenre, a lejart sutire es a nem letezo rendelesre is.
  // Mindre ugyanaz a semleges oldal jar (bolt-bejaras 10. hibaja,
  // 2026-12-24): se koszonet, se szam, es nem arulja el, melyik azonosito
  // letezik.
  const suti = await getRendelesMegtekintes()
  const vevo = await retrieveCustomer().catch(() => null)
  const sajat = (rendeles: { id: string; customer_id?: string | null }) =>
    megtekintesEngedelyezett(suti, rendeles.id) ||
    (!!vevo?.id && rendeles.customer_id === vevo.id)

  if (!order || !sajat(order)) {
    return <OrderNotShown countryCode={countryCode} signedIn={!!vevo?.id} />
  }

  // P4-2: egy vegyes kosár két rendelés lett; a visszaigazolás megnevezi a párt.
  // A pár is csak akkor, ha az is a látogatóé. A metadata-kulcs a háttérből ma
  // nem jön vissza (kártya d0d177a6, `sutiPar`): ilyenkor a leadáskor kapott
  // aláírt süti nevezi meg a párt.
  const ismertPar = kapcsoltRendeles(order.metadata) ?? sutiPar(suti, order.id)
  // a4be01b3: ha par nincs, a hatter mondja meg, hogy var-e meg bolti resz. Az
  // adat a szallitott rendeles kosarabol jon, nem a sutibol es nem a vevotol.
  // hibas lekerdezes nem "nincs bolti resz": `unknown`, es a lap tovabb figyel
  const boltiResz: BoltiResz | null = ismertPar
    ? null
    : ((await retrievePickupState(order.id)) ?? { state: "unknown" })
  const par =
    ismertPar ??
    (boltiResz?.state === "done"
      ? { id: boltiResz.order_id, bolti: true }
      : null)
  const talaltPar = par ? await retrieveOrder(par.id).catch(() => null) : null
  const parRendeles = talaltPar && sajat(talaltPar) ? talaltPar : null

  // the delivery methods in the page's language (card acf45cd3)
  const locale = localeOf(countryCode)
  const t = await vevoiForditas(locale)
  const kulcsok = await retrieveModSzovegKulcsok(locale)

  return (
    <>
      {/* purchase: one event per order shown (a mixed cart has two); the measurement gate sends it once per order (modules/suti/merokodok.tsx) */}
      <MerokodVasarlas esemeny={rendelesEsemeny(order)} />
      {parRendeles ? (
        <MerokodVasarlas esemeny={rendelesEsemeny(parRendeles)} />
      ) : null}
      <OrderCompletedTemplate
        order={modNevekANyelven(order, kulcsok, t)}
        par={parRendeles ? modNevekANyelven(parRendeles, kulcsok, t) : null}
        parBolti={par?.bolti ?? false}
        boltiResz={parRendeles ? null : boltiResz}
        countryCode={countryCode}
        vendeg={!vevo}
        masFiok={!!vevo && order.customer_id !== vevo.id}
      />
    </>
  )
}
