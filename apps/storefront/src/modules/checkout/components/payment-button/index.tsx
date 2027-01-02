"use client"

import { isManual, isStripeLike } from "@lib/constants"
import { placeOrder } from "@lib/data/cart"
import { kosarMarLeadva } from "./kosar-mar-leadva"
import { useSajatSor } from "../penztar-uzenet/doboz"
import type { FizetesiSzerepValasz } from "@lib/data/payment"
import {
  jelentKartyaElutasitast,
  inditsStripeKozosFizetest,
  stripeVisszarendezes,
} from "@lib/data/stripe"
import { useTranslate } from "@lib/i18n/use-translate"
import { jovairassalFizetve } from "@lib/util/husegpont"
import { szallitasKesz } from "@lib/util/ajandekkartya-vasarlas"
import { elkeltKosarUt } from "@lib/util/elkelt-darab"
import { hibaSzoveg } from "@lib/util/penztar-hiba"
import { HttpTypes } from "@medusajs/types"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { useElements, useStripe } from "@stripe/react-stripe-js"
import { unstable_rethrow, useParams, useRouter } from "next/navigation"
import React, { useRef, useState } from "react"
import {
  type StripeAllapot,
  stripeGombFelirat,
  stripeHibaFajta,
} from "@lib/util/stripe-allapot"
import ErrorMessage from "../error-message"
import HianyzoLepes from "../hianyzo-lepes"

type PaymentButtonProps = {
  cart: HttpTypes.StoreCart
  /**
   * AMIVEL A KOSAR FIZET, A HATTER SZAVAVAL.
   *
   * Azert kell, mert a szolgaltato AZONOSITOJA nem mondja meg: a sajat
   * utanvet-szolgaltatonk azonositoja kornyezeti beallitas a hatteren
   * (`ACROPORA_PP_COD`), es egy ide irt masolat ugyanannak a dontesnek a
   * masodik forrasa lenne. E nelkul a gomb a `default:` agra esne, es a vevo
   * egy letiltott gombot latna egy ervenyes fizetesi mod mellett.
   */
  fizetesiSzerep?: FizetesiSzerepValasz
  /** Vegyes kosar, Stripe: a kozos fizetes a leadaskor keszul. */
  stripeKozos?: boolean
  "data-testid": string
}

const PaymentButton: React.FC<PaymentButtonProps> = ({
  cart,
  fizetesiSzerep,
  stripeKozos,
  "data-testid": dataTestId,
}) => {
  const notReady =
    !cart ||
    !cart.shipping_address ||
    !cart.billing_address ||
    !cart.email ||
    !szallitasKesz(cart)

  const paymentSession = cart.payment_collection?.payment_sessions?.[0]

  switch (true) {
    /*
      A KARTYA MINDENT FIZET (495c0007; barracuda, #822): a vegosszeg nulla, a jovairas egy ajandekkartyae, es fizetesi
      munkamenet nincs (a jovairas utani frissites a regit eldobta). Nincs mit beszedni: a rendeles leadodik, mint a
      bolti fizetesnel, a webshop a lezaraskor vonja le a kartyarol. Munkamenet nelkul a lenti agak mind a default-ra
      esnenek, es a vevo nem tudna rendelni. Helyben merve a hatteren: egy nulla vegosszegu, kartyaval fedezett kosar
      fizetesi gyujtemeny nelkul is rendelesse valik.
    */
    case jovairassalFizetve(cart):
      return (
        <KozvetlenRendelesGomb
          notReady={notReady}
          osszeg={cart.total ?? 0}
          data-testid={dataTestId}
        />
      )
    case !!stripeKozos:
      return (
        <StripeKozosGomb
          notReady={notReady}
          cart={cart}
          data-testid={dataTestId}
        />
      )
    case isStripeLike(paymentSession?.provider_id):
      return (
        <StripePaymentButton
          notReady={notReady}
          cart={cart}
          data-testid={dataTestId}
        />
      )
    case isManual(paymentSession?.provider_id):
      return (
        <KozvetlenRendelesGomb
          notReady={notReady}
          osszeg={cart.total ?? 0}
          data-testid={dataTestId}
        />
      )
    /*
      UTANVET: ugyanaz a gomb, mint a bolti fizetesnel -- nincs mit beszedni a
      penztarban, a rendeles egyszeruen leadodik. A dij ekkorra MAR a kosaron
      van (a fizetesi lepes tette fel az egyeztetessel), tehat itt nincs mit
      szamolni, es nem is szabad: a rendeles lezarasa a hatteren ellenorzi, hogy
      a dij es a valasztott mod osszeillik-e.
    */
    case fizetesiSzerep === "COD" && !!paymentSession:
      return (
        <KozvetlenRendelesGomb
          notReady={notReady}
          osszeg={cart.total ?? 0}
          data-testid={dataTestId}
        />
      )
    /*
      ELORE UTALAS (bb3a6bd5): a penztarban nincs mit fizetni, a rendeles
      leadodik, es a fizetes fuggoben marad, amig az utalas be nem erkezik. A
      dijbekerot az OS-bol kuldjuk gombbal.
    */
    case fizetesiSzerep === "BANK_TRANSFER" && !!paymentSession:
      return (
        <KozvetlenRendelesGomb
          notReady={notReady}
          osszeg={cart.total ?? 0}
          data-testid={dataTestId}
        />
      )
    default:
      // no payment session (the last change of the cart dropped it): said, with the way back, not a grey button
      return <HianyzoLepes lepes="payment" />
  }
}

/** A Stripe visszatérési címe (3-D Secure és átirányításos módok után). */
export const visszateresiCim = (cartId: string, countryCode: unknown) =>
  `${window.location.origin}/api/payment-return?cart_id=${cartId}&country_code=${countryCode}`

/** A vevő számlázási adatai a kártya megerősítéséhez, a kosárból. */
const szamlazasiAdatok = (cart: HttpTypes.StoreCart) => ({
  name:
    cart.billing_address?.first_name + " " + cart.billing_address?.last_name,
  address: {
    city: cart.billing_address?.city ?? undefined,
    // a Stripe ISO-kodot var; a mezoben az orszagot nem kerdezzuk (`STRIPE_FIZETESI_MEZO`)
    country: cart.billing_address?.country_code?.toUpperCase() ?? undefined,
    line1: cart.billing_address?.address_1 ?? undefined,
    line2: cart.billing_address?.address_2 ?? undefined,
    postal_code: cart.billing_address?.postal_code ?? undefined,
    state: cart.billing_address?.province ?? undefined,
  },
  email: cart.email,
  phone: cart.billing_address?.phone ?? undefined,
})

type StripeGombProps = {
  cart: HttpTypes.StoreCart
  notReady: boolean
  "data-testid"?: string
  /** A fizetesi lepes allapot-panelje ebbol tudja, mit mutasson. */
  onAllapot?: (allapot: StripeAllapot) => void
  /** Az indulo allapot (a 3DS utani elutasitas: "Próbáld újra"). */
  kezdoAllapot?: StripeAllapot
  className?: string
  /**
   * A v2 (Picasso 73123): az ASZF-pipa hianya NEM `notReady` (az `disabled`, nem kattinthato, nem mond semmit), hanem `aria-disabled`: a kattintas a `onAszfAkadaly`-t hivja (a pipara gorget, kiirja a teendot), a
   * fizetes nem indul. Hiányzik: a regi viselkedes (a `notReady` tilt).
   */
  aszfAkadaly?: boolean
  onAszfAkadaly?: () => void
  /**
   * Ami a fizetes INDITASA ELOTT kell (a fizetesi oldalon: az ASZF-elfogadas
   * rogzitese a kosaron). Ha nem sikerul, a fizetes el sem indul.
   */
  elotte?: () => Promise<{ ok: true } | { ok: false; uzenet: string }>
}

/**
 * A FIZETESI LEPES LEADO GOMBJA A KERETEK SZERINT: heritage hatter, feher
 * felirat, mobilon teljes szelesseg. A `!` azert kell, mert a UI-gomb a sajat
 * fekete hatteret is kiteszi, es a ketto kozott csak a CSS sorrendje dontene.
 */
export const STRIPE_CTA_OSZTALY =
  "w-full !rounded-none !bg-acr-heritage !text-acr-white hover:!opacity-90 disabled:!bg-acr-slate whitespace-nowrap !px-4 !text-[15px] !font-semibold small:w-auto small:!px-6 small:!text-lg small:!font-normal small:min-w-[260px]"

/**
 * A MEZO NEM SZERKESZTHETO, AMIG A FIZETES FUT (a prompt 8. pontja). A Payment
 * Element sajat `readOnly` beallitasa; a kartyaadathoz igy sem nyulunk.
 */
const mezoZarolasa = (
  elements: ReturnType<typeof useElements>,
  zarva: boolean,
) => {
  elements?.getElement("payment")?.update({ readOnly: zarva })
}

/**
 * A ket Stripe-gomb kozos allapota: a felirat, a zarolas es a jelzes a
 * fizetesi lepes fele. Dupla kattintas nem indit masodik fizetest: amig fut,
 * a kezelo azonnal visszater.
 */
const useStripeAllapot = (
  onAllapot: StripeGombProps["onAllapot"],
  kezdoAllapot: StripeAllapot | undefined,
) => {
  const [allapot, setAllapot] = useState<StripeAllapot>(kezdoAllapot ?? "alap")
  const futRef = useRef(false)
  const jelez = (uj: StripeAllapot) => {
    setAllapot(uj)
    onAllapot?.(uj)
  }
  return { allapot, jelez, futRef }
}

/**
 * VEGYES KOSÁR, STRIPE (Balázs 2026-10-01, 1-es út): a két rendelés EGY
 * Stripe-fizetése a leadáskor készül.
 *
 * A sorrend kötött:
 * 1. `elements.submit()`: a halasztott kártyamező ellenőrzése, mielőtt bármi
 *    változna a háttérben;
 * 2. `stripe-start`: a háttér most bontja a kosarat, és most készíti a közös
 *    PaymentIntentet (a két kosár együttes összegére, csak kártyára);
 * 3. `confirmPayment` ezzel a titokkal: a zárolás a kártyán;
 * 4. a leadás (`complete-split`, a „közösen fizetett” ágon mindkét rendelés).
 *
 * Ha a kártya nem ment át, a háttér visszarendezi a kosarat, és a zárolást
 * elengedi (`stripe-rejoin`), hogy a vevő újra próbálhasson vagy mást
 * választhasson. A 3-D Secure átirányítás után a `payment-return` útvonal
 * fejezi be ugyanígy.
 */
export const StripeKozosGomb = ({
  cart,
  notReady,
  "data-testid": dataTestId,
  onAllapot,
  kezdoAllapot,
  className,
  elotte,
  aszfAkadaly = false,
  onAszfAkadaly,
}: StripeGombProps) => {
  const t = useTranslate()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const sajatSor = useSajatSor(errorMessage)
  const { allapot, jelez, futRef } = useStripeAllapot(onAllapot, kezdoAllapot)
  const stripe = useStripe()
  const elements = useElements()
  const { countryCode } = useParams()
  const router = useRouter()

  const lead = async () => {
    try {
      const eredmeny = await placeOrder(undefined, String(countryCode), {
        megerositettKartya: true,
        latottOsszeg: cart.total ?? 0,
      })
      if (!eredmeny.ok) {
        setErrorMessage(hibaSzoveg(t, eredmeny))
        jelez("alap")
      }
    } catch (hiba) {
      // a sikeres leadas `redirect`-tel zarul (lasd fent): azt atengedjuk
      unstable_rethrow(hiba)
      // a valasz veszhetett el: a kosar lehet mar rendeles
      if (await marLeadva()) return
      setErrorMessage(t("checkoutPayment.errOrderFailed"))
      jelez("alap")
    }
  }

  const marLeadva = async () => {
    const allas = await kosarMarLeadva(String(countryCode))
    if (allas.hiba) {
      setErrorMessage(hibaSzoveg(t, allas.hiba))
      jelez("alap")
    }
    return allas.leadva
  }

  const elutasitva = () => {
    if (onAllapot) {
      jelez("elutasitva")
    } else {
      setErrorMessage(t("checkoutPayment.cardDeclined"))
      jelez("elutasitva")
    }
  }

  const handlePayment = async () => {
    if (!stripe || !elements || futRef.current) {
      return
    }

    futRef.current = true
    setErrorMessage(null)
    jelez("feldolgozas")
    mezoZarolasa(elements, true)
    let kartyahozErt = false

    try {
      // egy korabbi nyomas mar leadta (a valasz elveszett): nem indul uj fizetes
      if (await marLeadva()) return
      if (elotte) {
        const elozetes = await elotte()
        if (!elozetes.ok) {
          setErrorMessage(hibaSzoveg(t, elozetes))
          jelez("alap")
          return
        }
      }
      const ellenorzes = await elements.submit()
      if (ellenorzes.error) {
        if (stripeHibaFajta(ellenorzes.error) !== "validacio") {
          setErrorMessage(
            ellenorzes.error.message ?? t("checkoutPayment.errPaymentFailed"),
          )
        }
        jelez("alap")
        return
      }

      const inditas = await inditsStripeKozosFizetest(cart.id, cart.total ?? 0)
      if (!inditas.ok) {
        if (inditas.elkelt) {
          router.push(
            elkeltKosarUt(
              inditas.elkelt,
              cart.shipping_address?.country_code?.toLowerCase(),
              String(countryCode),
            ),
          )
          return
        }
        setErrorMessage(hibaSzoveg(t, inditas))
        jelez("alap")
        return
      }

      kartyahozErt = true
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        clientSecret: inditas.titok,
        confirmParams: {
          return_url: visszateresiCim(cart.id, countryCode),
          payment_method_data: { billing_details: szamlazasiAdatok(cart) },
        },
        redirect: "if_required",
      })

      const zarolva = (allapotNev?: string) =>
        allapotNev === "requires_capture" || allapotNev === "succeeded"

      if (error) {
        if (zarolva(error.payment_intent?.status)) {
          await lead()
          return
        }
        // a kártyát a Stripe elutasította: a háttér a Stripe-ot olvassa, és a visszarendezés ELŐTT jelzünk (az eldobja a munkameneteket)
        if (stripeHibaFajta(error) === "elutasitas") {
          await jelentKartyaElutasitast(cart.id)
        }
        await stripeVisszarendezes(cart.id)
        if (stripeHibaFajta(error) === "elutasitas") {
          elutasitva()
        } else {
          if (stripeHibaFajta(error) !== "validacio") {
            setErrorMessage(
              error.message ?? t("checkoutPayment.errPaymentFailed"),
            )
          }
          jelez("alap")
        }
        return
      }

      if (zarolva(paymentIntent?.status)) {
        await lead()
        return
      }

      await jelentKartyaElutasitast(cart.id)
      await stripeVisszarendezes(cart.id)
      elutasitva()
    } catch (hiba) {
      // a page older than the shop behind it cannot call it: said, instead of a button that works forever
      unstable_rethrow(hiba)
      setErrorMessage(
        t(
          kartyahozErt
            ? "checkoutPayment.errPaymentFailed"
            : "checkoutPayment.errStalePage",
        ),
      )
      jelez("alap")
    } finally {
      futRef.current = false
      mezoZarolasa(elements, false)
    }
  }

  return (
    <>
      <Button
        disabled={
          !stripe ||
          !elements ||
          notReady ||
          allapot === "feldolgozas" ||
          allapot === "ellenorzes"
        }
        onClick={aszfAkadaly ? onAszfAkadaly : handlePayment}
        aria-disabled={aszfAkadaly || undefined}
        size="large"
        className={className}
        aria-busy={allapot === "feldolgozas" || allapot === "ellenorzes"}
        data-testid={dataTestId}
        data-allapot={allapot}
      >
        {stripeGombFelirat(allapot, t)}
      </Button>
      <ErrorMessage
        error={sajatSor}
        data-testid="stripe-payment-error-message"
      />
    </>
  )
}

/**
 * A NEM BONTOTT KOSAR STRIPE-GOMBJA: a munkamenet a mod valasztasakor
 * keszult, itt a kartya megerositese es a leadas jon. Ugyanaz az allapotgep,
 * mint a vegyes kosarnal; a visszarendezes itt nem kell, mert nincs bontas.
 */
export const StripePaymentButton = ({
  cart,
  notReady,
  "data-testid": dataTestId,
  onAllapot,
  kezdoAllapot,
  className,
  elotte,
  aszfAkadaly = false,
  onAszfAkadaly,
}: StripeGombProps) => {
  const t = useTranslate()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const sajatSor = useSajatSor(errorMessage)
  const { allapot, jelez, futRef } = useStripeAllapot(onAllapot, kezdoAllapot)

  /*
    A HIBA A MUVELET VALASZABOL JON, NEM A KIVETELBOL.

    Itt korabban `.catch((err) => setErrorMessage(err.message))` allt.
    Produkcioban a Next a szerver-muveletbol DOBOTT hiba uzenetet lecsereli
    egy altalanos angol mondatra (#371); egy VISSZAADOTT ertek atmegy.

    A SIKER NEM IDE TER VISSZA: a `placeOrder` atiranyit a visszaigazolo
    lapra. Ha ez a fuggveny egyaltalan visszater, az kudarc.
  */
  const marLeadva = async () => {
    const allas = await kosarMarLeadva(String(countryCode))
    if (allas.hiba) {
      setErrorMessage(hibaSzoveg(t, allas.hiba))
      jelez("alap")
    }
    return allas.leadva
  }

  const onPaymentCompleted = async () => {
    try {
      const eredmeny = await placeOrder(undefined, String(countryCode), {
        megerositettKartya: true,
        latottOsszeg: cart.total ?? 0,
      })

      if (!eredmeny.ok) {
        setErrorMessage(hibaSzoveg(t, eredmeny))
        jelez("alap")
      }
    } catch (hiba) {
      /*
        A VEZERLO-DOBAST ATENGEDJUK. A sikeres rendeles `redirect`-tel zarul,
        es a Next azt kivetelkent valositja meg. Nem-Next hibara ez a hivas
        nem csinal semmit.
      */
      unstable_rethrow(hiba)
      // a valasz veszhetett el: a kosar lehet mar rendeles
      if (await marLeadva()) return
      setErrorMessage(t("checkoutPayment.errOrderFailed"))
      jelez("alap")
    }
  }

  const stripe = useStripe()
  const elements = useElements()
  const { countryCode } = useParams()

  const handlePayment = async () => {
    if (!stripe || !elements || !cart || futRef.current) {
      return
    }

    futRef.current = true
    setErrorMessage(null)
    jelez("feldolgozas")
    mezoZarolasa(elements, true)
    let kartyahozErt = false

    try {
      // egy korabbi nyomas mar leadta (a valasz elveszett): nem indul uj fizetes
      if (await marLeadva()) return
      if (elotte) {
        const elozetes = await elotte()
        if (!elozetes.ok) {
          setErrorMessage(hibaSzoveg(t, elozetes))
          jelez("alap")
          return
        }
      }
      kartyahozErt = true
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: visszateresiCim(cart.id, countryCode),
          payment_method_data: { billing_details: szamlazasiAdatok(cart) },
        },
        // Only leave the site when the selected method actually requires it, so
        // card payments still complete inline.
        redirect: "if_required",
      })

      if (error) {
        const pi = error.payment_intent

        if (
          (pi && pi.status === "requires_capture") ||
          (pi && pi.status === "succeeded")
        ) {
          await onPaymentCompleted()
          return
        }

        const fajta = stripeHibaFajta(error)
        if (fajta === "elutasitas") {
          // a háttér a Stripe-ból ellenőrzi, hogy tényleg elutasítás volt-e; a fizetési űrlap nem vár rá
          void jelentKartyaElutasitast(cart.id)
          if (!onAllapot) setErrorMessage(t("checkoutPayment.cardDeclined"))
          jelez("elutasitva")
        } else {
          if (fajta !== "validacio") setErrorMessage(error.message || null)
          jelez("alap")
        }
        return
      }

      if (
        paymentIntent.status === "requires_capture" ||
        paymentIntent.status === "succeeded"
      ) {
        await onPaymentCompleted()
        return
      }

      jelez("alap")
    } catch (hiba) {
      // a page older than the shop behind it cannot call it: said, instead of a button that works forever
      unstable_rethrow(hiba)
      setErrorMessage(
        t(
          kartyahozErt
            ? "checkoutPayment.errPaymentFailed"
            : "checkoutPayment.errStalePage",
        ),
      )
      jelez("alap")
    } finally {
      futRef.current = false
      mezoZarolasa(elements, false)
    }
  }

  return (
    <>
      <Button
        disabled={
          !stripe ||
          !elements ||
          notReady ||
          allapot === "feldolgozas" ||
          allapot === "ellenorzes"
        }
        onClick={aszfAkadaly ? onAszfAkadaly : handlePayment}
        aria-disabled={aszfAkadaly || undefined}
        size="large"
        className={className}
        aria-busy={allapot === "feldolgozas" || allapot === "ellenorzes"}
        data-testid={dataTestId}
        data-allapot={allapot}
      >
        {stripeGombFelirat(allapot, t)}
      </Button>
      <ErrorMessage
        error={sajatSor}
        data-testid="stripe-payment-error-message"
      />
    </>
  )
}

const KozvetlenRendelesGomb = ({
  notReady,
  osszeg,
}: {
  notReady: boolean
  /** The total the page shows beside this button. */
  osszeg: number
}) => {
  const t = useTranslate()
  const { countryCode } = useParams()
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const sajatSor = useSajatSor(errorMessage)

  /*
    A HIBA A MUVELET VALASZABOL JON, NEM A KIVETELBOL.

    Itt korabban `.catch((err) => setErrorMessage(err.message))` allt.
    Produkcioban a Next a szerver-muveletbol DOBOTT hiba uzenetet lecsereli
    egy altalanos angol mondatra (#371); egy VISSZAADOTT ertek atmegy.

    A SIKER NEM IDE TER VISSZA: a `placeOrder` atiranyit a visszaigazolo
    lapra. Ha ez a fuggveny egyaltalan visszater, az kudarc.
  */
  const onPaymentCompleted = async () => {
    try {
      const eredmeny = await placeOrder(undefined, String(countryCode), {
        latottOsszeg: osszeg,
      })

      if (!eredmeny.ok) {
        setErrorMessage(hibaSzoveg(t, eredmeny))
      }
    } catch (hiba) {
      /*
        A VEZERLO-DOBAST ATENGEDJUK. A sikeres rendeles `redirect`-tel zarul,
        es a Next azt kivetelkent valositja meg. A szerver-muvelet valaszat a
        keret dolgozza fel, tehat ez a dobas VALOSZINULEG el sem jut idaig --
        de VALODI RENDELES NELKUL ezt nem tudom lemerni, es a regi
        `.catch(...)` alak ugyanezt a kockazatot vitte, csak orzo nelkul.
        Nem-Next hibara ez a hivas nem csinal semmit.
      */
      unstable_rethrow(hiba)
      // a valasz veszhetett el: a kosar lehet mar rendeles
      const allas = await kosarMarLeadva(String(countryCode))
      if (allas.hiba) setErrorMessage(hibaSzoveg(t, allas.hiba))
      else if (!allas.leadva)
        setErrorMessage(t("checkoutPayment.errOrderFailed"))
    } finally {
      setSubmitting(false)
    }
  }

  const handlePayment = () => {
    setSubmitting(true)

    onPaymentCompleted()
  }

  return (
    <>
      <Button
        disabled={notReady}
        isLoading={submitting}
        onClick={handlePayment}
        size="large"
        data-testid="submit-order-button"
      >
        {t("checkoutPayment.placeOrder")}
      </Button>
      <ErrorMessage
        error={sajatSor}
        data-testid="manual-payment-error-message"
      />
    </>
  )
}

export default PaymentButton
