import { retrieveCart } from "@lib/data/cart"
import { sajatKosarLeadva } from "@lib/data/leadott-kosar"
import LeadottKosar from "@modules/checkout/components/leadott-kosar"
import { listCartShippingMethods } from "@lib/data/fulfillment"
import {
  hasznalhatoTelefon,
  hianyzikASzallitasiTelefon,
  kosarTelefonja,
} from "@lib/util/szallitasi-telefon"
import { visszateresMegerositve } from "@lib/data/visszateres"
import { getPenztarUzenet, getPenztarUzenetNev } from "@lib/data/cookies"
import PenztarUzenet from "@modules/checkout/components/penztar-uzenet"
import { kosarEsemeny } from "@lib/util/merokod-tetelek"
import { MerokodPenztar } from "@modules/suti/merokod-kibocsatok"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { retrieveCustomer } from "@lib/data/customer"
import { getCartPaymentOptions } from "@lib/data/payment"
import { isStripeLike } from "@lib/constants"
import { localeOf } from "@lib/i18n/locale"
import { retrieveModSzovegKulcsok } from "@lib/data/mod-nevek"
import { modNevekANyelven } from "@lib/util/mod-nevek"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { lepesjelzoAllas } from "@lib/util/penztar-lepes"
import StepIndicator from "@modules/cart/components/step-indicator"
import PaymentWrapper from "@modules/checkout/components/payment-wrapper"
import CheckoutForm from "@modules/checkout/templates/checkout-form"
import { vanMentettAlapCim } from "@lib/util/penztar-cim-elovalasztas"
import { cimLepesreVisz } from "@lib/util/penztar-hianyzo-lepes"
import CimLepesVedo from "@modules/checkout/components/cim-lepes-vedo"
import SzallitasMegerositesVedo from "@modules/checkout/components/szallitas-megerosites-vedo"
import { kosarTetelUjjlenyomat } from "@lib/util/kosar-tetelek"
import CheckoutSummary from "@modules/checkout/templates/checkout-summary"
import FizetesiOldal from "@modules/checkout/templates/fizetesi-oldal"
import { Metadata } from "next"
import { redirect } from "next/navigation"

export async function generateMetadata(props: {
  params: Promise<{ countryCode: string }>
}): Promise<Metadata> {
  const { countryCode } = await props.params
  // A cim a bongeszo fulen latszik, tehat a vevo olvassa: szotar-kulcs, nyelvenkent.
  return {
    title: (await vevoiForditas(localeOf(countryCode)))("checkoutPage.title"),
    // NEM INDEXELHETO (S12, nautilus audit 2026-12-16): a robots.txt NEM tiltja (a noindexet a Google csak letoltve latja), tehat a laponkenti meta robots az egyetlen jel
    robots: { index: false, follow: false },
  }
}

/**
 * URES KOSARRAL A VEVO A KOSARBA KERUL, NEM EGY 404-RE.
 *
 * === A MERT HIBA (1d6e612a) ===
 *
 * Sajat meres a kitelepitett lapon (2026-09-14,
 * `agents/murena/scripts/ures-kosar-penztar.cjs`), KET allapotban -- es a ketto
 * MASKEPP viselkedett, holott a vevonek ugyanaz a helyzet:
 *
 *   NINCS kosar (friss munkamenet)   HTTP 404, az ALTALANOS "Nincs ilyen oldal"
 *   VAN kosar, de URES               HTTP 200, es a SZALLITASI CIM urlapja
 *
 *   POZITIV KONTROLL, ugyanabban a korben:
 *   TELI kosar                       HTTP 200, "Szállítási cím", urlap all
 *
 * A kontroll nelkul a 404 az utvonalrol is szolhatott volna; igy viszont
 * biztos, hogy a kosar allapota donti el.
 *
 * A KARTYA CSAK AZ ELSOT ISMERTE. A masodik rosszabb: a vevo nekiallhat
 * kitolteni egy szallitasi cimet egy URES rendeleshez, es csak kesobb derul ki,
 * hogy nincs mit megvenni.
 *
 * === MIERT ATIRANYITAS, ES NEM SAJAT URES-UZENET ===
 *
 * A valasz MAR MEGVAN, es meg is van tervezve: a kosar lapja nem egy "ures"
 * feliratot mutat, hanem HAROM KIINDULOPONTOT (`EmptyCartMessage`). Egy masodik
 * ures-uzenet a penztaron ugyanarra a helyzetre ket kulonbozo valaszt adna, es
 * a ketto elobb-utobb szetcsuszna.
 *
 * ES NEM `notFound()`: a penztar-lap LETEZIK, csak nincs mit fizetni. A 404 azt
 * mondja a vevonek (es a keresonek), hogy rossz helyen jar -- holott jo helyen
 * jar, csak ures a kosara.
 */
export default async function Checkout(props: {
  params: Promise<{ countryCode: string }>
  searchParams?: Promise<{
    step?: string
    ellenorzes?: string
    payment_intent?: string
  }>
}) {
  const { countryCode } = await props.params
  const { step, ellenorzes, payment_intent } = (await props.searchParams) ?? {}
  const cart = await retrieveCart(undefined, undefined, { now: true })
  // a cart that is already an order is not paid for again: it goes on to the confirmation (card d7578262)
  if (cart && (await sajatKosarLeadva())) return <LeadottKosar />

  // A KET AGAT EGYUTT KEZELJUK, mert a vevo szamara ugyanaz: nincs mit fizetni.
  if (!cart || (cart.items?.length ?? 0) === 0) {
    redirect(`/${countryCode}/cart`)
  }
  if (cimLepesreVisz(step, cart)) {
    redirect(`/${countryCode}/checkout?step=address`)
  }

  // the delivery method in the page's language (card acf45cd3): the summaries print the cart's own, Hungarian, name
  const locale = localeOf(countryCode)
  const t = await vevoiForditas(locale)
  const nevesKosar = modNevekANyelven(
    cart,
    await retrieveModSzovegKulcsok(locale),
    t,
  )

  const customer = await retrieveCustomer()
  /*
    VEGYES KOSÁR STRIPE-PAL (Balázs 2026-10-01): a kártyamező ilyenkor
    halasztott, a közös fizetés a leadáskor készül. A burok ehhez tudja meg,
    hogy a kosár vegyes-e, és kínálja-e a háttér a Stripe-ot.
  */
  // begin_checkout: the page says it, once per cart (the measurement gate decides: modules/suti/merokodok.tsx)
  const penztarEsemeny = kosarEsemeny(cart.items)
  const lehetosegek = await getCartPaymentOptions(cart.id)
  const stripeKinalva = !!lehetosegek?.allowed_payment_providers.some((mod) =>
    isStripeLike(mod.id),
  )
  const vegyesStripe = !!lehetosegek?.split && stripeKinalva

  /*
    A FIZETESI LEPES A FIGMA SZERINTI OLDAL (209:3 / 209:133). A burok az
    egesz oldalt fogja, mert a cselekvo gomb az osszesitoben all, es a Stripe
    mezojevel egy kornyezetben kell eljen. A tobbi lepes valtozatlan.
  */
  const vanMentettCim = vanMentettAlapCim(cart, customer)

  const uzenet = await getPenztarUzenet(cart.id)
  const uzenetNev =
    uzenet === "elengedveKeves" ? await getPenztarUzenetNev(cart.id) : null

  if (step === "payment") {
    // the 3-D Secure return places the order without a press: decided here, on a read without the cache
    const megerositve =
      ellenorzes === "1" && (await visszateresMegerositve(payment_intent))
    return (
      <>
        <CimLepesVedo kosarId={cart.id} vanMentettCim={vanMentettCim} />
        <MerokodPenztar esemeny={penztarEsemeny} kosar={cart.id} />
        <PaymentWrapper
          cart={nevesKosar}
          vegyesStripe={vegyesStripe}
          mindigHalasztott={stripeKinalva}
          kartyaMinimum={lehetosegek?.card_minimum_huf}
        >
          {uzenet ? (
            <div className="mx-auto max-w-[1440px] px-4 pt-8 small:px-16">
              <PenztarUzenet fajta={uzenet} nev={uzenetNev} />
            </div>
          ) : null}
          <FizetesiOldal
            cart={nevesKosar}
            countryCode={countryCode}
            visszateresMegerositve={megerositve}
          />
        </PaymentWrapper>
      </>
    )
  }

  // the order button's step: the same phone guard as the payment page; the options are asked only when the cart has no usable number
  const telefonHianyzik =
    step === "review" &&
    !hasznalhatoTelefon(kosarTelefonja(cart)) &&
    hianyzikASzallitasiTelefon(cart, await listCartShippingMethods(cart.id))

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 small:px-16 small:py-[52px]">
      <CimLepesVedo kosarId={cart.id} vanMentettCim={vanMentettCim} />
      {/* the order button's step, opened by its address (a new tab, a bookmark): the same guard as the payment page (barracuda, #1243) */}
      {step === "review" ? (
        <SzallitasMegerositesVedo
          kosarId={cart.id}
          kosarMod={cart.shipping_methods?.at(-1)?.shipping_option_id ?? null}
          kosarTetelek={kosarTetelUjjlenyomat(cart.items)}
          telefonHianyzik={telefonHianyzik}
        />
      ) : null}
      <MerokodPenztar esemeny={penztarEsemeny} kosar={cart.id} />
      <div className="pb-4">
        <StepIndicator
          active={lepesjelzoAllas(step)}
          countryCode={countryCode}
        />
      </div>
      <h1
        className={
          a2Aktiv(process.env)
            ? "pb-8 font-text text-h1 text-tk-ink"
            : "pb-8 font-kiemelt text-[40px] font-normal leading-[44px] tracking-[-0.01em] text-acr-ink small:text-[58px] small:leading-[62px]"
        }
      >
        {t("checkoutPage.title")}
      </h1>
      <PenztarUzenet fajta={uzenet} nev={uzenetNev} />
      <div className="grid grid-cols-1 gap-y-8 small:grid-cols-[minmax(0,1fr)_452px] small:items-start small:gap-x-[44px]">
        <PaymentWrapper
          cart={nevesKosar}
          vegyesStripe={vegyesStripe}
          kartyaMinimum={lehetosegek?.card_minimum_huf}
        >
          <CheckoutForm
            cart={nevesKosar}
            customer={customer}
            countryCode={countryCode}
          />
        </PaymentWrapper>
        <CheckoutSummary
          cart={nevesKosar}
          countryCode={countryCode}
          savMutat={step !== "review"}
        />
      </div>
    </div>
  )
}
