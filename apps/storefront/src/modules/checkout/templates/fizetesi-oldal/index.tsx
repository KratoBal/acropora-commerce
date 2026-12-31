import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"
import { lepesCim } from "@lib/util/lepes-cim"
import { retrieveCartShippingClass } from "@lib/data/cart"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { engedelyezettFizetesiModok } from "@lib/util/fizetesi-modok"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { listCartShippingMethods } from "@lib/data/fulfillment"
import { boltiOpcioValasztva } from "@lib/data/kosar-atvetel"
import {
  getCartPaymentOptions,
  listCartPaymentMethods,
} from "@lib/data/payment"
import { localeOf } from "@lib/i18n/locale"
import { HttpTypes } from "@medusajs/types"
import { splitNoticeProps } from "@modules/cart/components/pickup-notice/pickup-notice"
import SplitNotice from "@modules/cart/components/pickup-notice/split-notice"
import StepIndicator from "@modules/cart/components/step-indicator"
import AszfNegyzet, {
  AszfProvider,
} from "@modules/checkout/components/aszf-elfogadas"
import Payment from "@modules/checkout/components/payment"
import PenztarKartya from "@modules/checkout/components/penztar-kartya"
import RendelesiAdatok from "@modules/checkout/components/rendelesi-adatok"
import Rendelesed from "@modules/checkout/components/rendelesed"
import { pontAllapot } from "@lib/data/husegpont"
import { jovairassalFizetve, type PontAllapot } from "@lib/util/husegpont"
import SzallitasiCsoportok from "@modules/checkout/components/szallitasi-csoportok"
import { kosarTetelUjjlenyomat } from "@lib/util/kosar-tetelek"
import SzallitasMegerositesVedo from "@modules/checkout/components/szallitas-megerosites-vedo"
import { hianyzikASzallitasiTelefon } from "@lib/util/szallitasi-telefon"

/**
 * A FIZETESI OLDAL (Figma 209:3 desktop, 209:133 mobil; B hatokor, Balazs
 * 2026-10-05 12:54 UTC: "igen jo lenne a vegleges kinezetet latni").
 *
 * Bal oszlop: Fizetési mód, Rendelési adatok, Szállítási csoportok, Rendelés
 * véglegesítése (ASZF). Jobb oszlop: Rendelésed, benne a cselekvo gomb, amit
 * a fizetesi resz rajzol oda (`PENZTAR_CTA_HELY`), mert a gomb a Stripe
 * mezojevel egy kornyezetben kell eljen. Mobilon ugyanez egymas alatt, a gomb
 * a kepernyo aljara ragad.
 *
 * A KOSAR ES A FIZETES LOGIKAJA VALTOZATLAN: ugyanaz a `Payment` komponens
 * fut, csak oldal-modban (cim nelkul, a gombot az osszesitobe rajzolja, es az
 * ASZF pipat varja).
 *
 * A STRIPE BIZALMI MONDATA NEM ITT ALL (acrobot 27110, jovahagyva): a
 * veglegesites kartyaja minden modnal latszik, a mondat viszont csak a
 * bankkartyas fizetesrol igaz. A kartya paneljen all, ami csak a bankkartya
 * kivalasztasakor nyilik ki (`StripePaymentContainer`).
 */
type Lehetosegek = Awaited<ReturnType<typeof getCartPaymentOptions>>
type Osztaly = Awaited<ReturnType<typeof retrieveCartShippingClass>>

/** A kirajzolás: az adatokat a hívó adja (az oldal a háttértől kéri, a próba fix adatot ad). */
export async function FizetesiOldalNezet({
  cart,
  countryCode,
  paymentMethods,
  lehetosegek,
  osztaly,
  szemelyesAtvetel = false,
  telefonHianyzik = false,
  visszateresMegerositve,
  pontok = null,
}: {
  /** what the shop says about the customer's loyalty points and this cart; null: no row */
  pontok?: PontAllapot | "hiba" | null
  telefonHianyzik?: boolean
  visszateresMegerositve?: boolean
  cart: HttpTypes.StoreCart
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
  paymentMethods: { id: string }[] | null
  lehetosegek: Lehetosegek
  osztaly: Osztaly
  /** a kosar szallitasi modja személyes átvétel (a szallitasi opcio `pickup` tipusu): a csoport cimkeje "Atvetel" */
  szemelyesAtvetel?: boolean
}) {
  const t = await vevoiForditas(localeOf(countryCode))
  const a2 = a2Aktiv(process.env)

  return (
    <AszfProvider>
      <SzallitasMegerositesVedo
        kosarId={cart.id}
        kosarMod={cart.shipping_methods?.at(-1)?.shipping_option_id ?? null}
        kosarTetelek={kosarTetelUjjlenyomat(cart.items)}
        telefonHianyzik={telefonHianyzik}
      />
      <div className="mx-auto max-w-[1440px] px-4 py-8 small:px-16 small:py-[52px]">
        <div className="pb-4">
          <StepIndicator active={2} countryCode={countryCode} />
        </div>
        {a2 ? null : (
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-acr-heritage">
            {t("checkoutPage.title")}
          </p>
        )}
        <h1
          {...lepesCim("payment")}
          className={
            a2
              ? "font-text text-h1 text-tk-ink"
              : "mt-1 font-kiemelt text-[34px] font-normal leading-[40px] tracking-[-0.01em] text-acr-ink small:text-[44px] small:leading-[52px]"
          }
        >
          {t("cartPage.stepPayment")}
        </h1>
        <p
          className={
            a2
              ? "mt-2 font-text text-body text-tk-muted"
              : "mt-2 text-[14px] text-acr-slate"
          }
        >
          {/* ajandekkartyanal nincs szallitasi adat (kartya 125456f5) */}
          {t(
            jovairassalFizetve(cart)
              ? digitalisKosar(cart)
                ? "checkoutPayment.leadCoveredDigital"
                : "checkoutPayment.leadCovered"
              : digitalisKosar(cart)
                ? "checkoutPayment.leadDigital"
                : "checkoutPayment.lead",
          )}
        </p>
        <div className="mt-6 grid grid-cols-1 gap-6 small:mt-8 small:grid-cols-[1fr_400px] small:gap-8">
          <div className="flex min-w-0 flex-col gap-6">
            <PenztarKartya
              cim={t("checkoutPayment.cardMode")}
              data-testid="fizetesi-mod-kartya"
            >
              <Payment
                visszateresMegerositve={visszateresMegerositve}
                cart={cart}
                oldal
                halasztott
                vegyes={lehetosegek?.split ?? false}
                availablePaymentMethods={paymentMethods ?? []}
                utanvetDijAjanlat={
                  lehetosegek?.cash_on_delivery_fee_offer ?? null
                }
                engedelyezettModok={
                  lehetosegek?.allowed_payment_providers ?? []
                }
                cardMinimum={
                  lehetosegek?.card_below_minimum
                    ? lehetosegek.card_minimum_huf
                    : null
                }
              />
            </PenztarKartya>
            <RendelesiAdatok cart={cart} countryCode={countryCode} />
            <SzallitasiCsoportok
              cart={cart}
              boltiTetelek={osztaly?.split_line_ids ?? []}
              szemelyesAtvetel={szemelyesAtvetel}
              countryCode={countryCode}
            />
            <PenztarKartya
              cim={t("checkoutPayment.cardFinalize")}
              data-testid="veglegesites"
            >
              <AszfNegyzet />
            </PenztarKartya>
          </div>
          <aside className="flex flex-col gap-4 small:sticky small:top-4 small:self-start">
            <Rendelesed
              cart={cart}
              t={t}
              a2={a2}
              pontok={pontok}
              utanvetValaszthato={engedelyezettFizetesiModok(
                paymentMethods ?? [],
                lehetosegek?.allowed_payment_providers ?? [],
              ).some((mod) => mod.role === "COD")}
              ertesites={
                <SplitNotice
                  {...splitNoticeProps(
                    cart.items ?? [],
                    osztaly,
                    cart.payment_collection?.payment_sessions?.find(
                      (session) => session.status === "pending",
                    )?.provider_id,
                  )}
                  kosar={cart}
                  countryCode={countryCode}
                />
              }
            />
          </aside>
        </div>
      </div>
    </AszfProvider>
  )
}

export default async function FizetesiOldal({
  cart,
  countryCode,
  visszateresMegerositve,
}: {
  cart: HttpTypes.StoreCart
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
  /** the 3-D Secure return matches the cart's current card payment (`visszateresMegerositve`) */
  visszateresMegerositve?: boolean
}) {
  const pontok = await pontAllapot()
  const paymentMethods = await listCartPaymentMethods(cart.region?.id ?? "")
  const lehetosegek = await getCartPaymentOptions(cart.id)
  const osztaly = await retrieveCartShippingClass()
  // a kosar szallitasi modja személyes átvétel-e: a valasztott opcio fulfillment halmazanak tipusa `pickup` (ugyanaz a jel,
  // amit a szallitasi lepes hasznal), nem kovetkeztetes a nevebol
  const valasztottOpcio = cart.shipping_methods?.at(-1)?.shipping_option_id
  const opciok = valasztottOpcio ? await listCartShippingMethods(cart.id) : null
  const szemelyesAtvetel = boltiOpcioValasztva(opciok, valasztottOpcio)

  return (
    <FizetesiOldalNezet
      visszateresMegerositve={visszateresMegerositve}
      cart={cart}
      countryCode={countryCode}
      paymentMethods={paymentMethods}
      lehetosegek={lehetosegek}
      osztaly={osztaly}
      pontok={pontok}
      szemelyesAtvetel={szemelyesAtvetel}
      // a 3-D Secure return places the order on this page, with the money already held (the backend lets it through too): the
      // phone guard does not take the buyer away from it (barracuda, #1311)
      telefonHianyzik={
        !visszateresMegerositve && hianyzikASzallitasiTelefon(cart, opciok)
      }
    />
  )
}
