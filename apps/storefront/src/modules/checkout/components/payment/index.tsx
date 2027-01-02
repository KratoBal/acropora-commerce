"use client"
import { useA2 } from "@modules/common/a2-context"
import { KARTYA, LINK } from "@modules/common/megjelenes"
import { RadioGroup } from "@headlessui/react"
import { isStripeLike, paymentInfoMap } from "@lib/constants"
import { ajandekkartyaJovairas } from "@lib/util/ajandekkartya"
import { jovairasNeve, jovairassalFizetve } from "@lib/util/husegpont"
import { szallitasKesz } from "@lib/util/ajandekkartya-vasarlas"
import { hianyzoLepes } from "@lib/util/penztar-hianyzo-lepes"
import HianyzoLepes from "@modules/checkout/components/hianyzo-lepes"
import {
  type EngedelyezettFizetesiMod,
  engedelyezettFizetesiModok,
  fizetesiModAlcim,
  fizetesiModCimke,
} from "@lib/util/fizetesi-modok"
import { STRIPE_PUBLIKUS_KULCS } from "@lib/util/stripe-kulcs"
import { utanvetAlcim } from "@lib/util/utanvet-alcim"
import {
  initiatePaymentSession,
  placeOrder,
  mentsRendelesiNyelvet,
  rogzitsAszfElfogadast,
} from "@lib/data/cart"
import { egyeztesdAzUtanvetDijat } from "@lib/data/payment"
import { valasszKartyatVegyesKosarra } from "@lib/data/stripe"
import { convertToLocale } from "@lib/util/money"
import { useLocale, useTranslate } from "@lib/i18n/use-translate"
import { hibaSzoveg } from "@lib/util/penztar-hiba"
import { type StripeAllapot, stripeGombFelirat } from "@lib/util/stripe-allapot"
import { CheckCircleSolid, CreditCard } from "@medusajs/icons"
import ErrorMessage from "@modules/checkout/components/error-message"
import PaymentContainer, {
  StripePaymentContainer,
} from "@modules/checkout/components/payment-container"
import {
  STRIPE_CTA_OSZTALY,
  StripeKozosGomb,
  StripePaymentButton,
} from "@modules/checkout/components/payment-button"
import StripeAllapotPanel from "@modules/checkout/components/stripe-allapot"
import ExpressFizetes from "@modules/checkout/components/payment-button/express"
import { kosarMarLeadva } from "@modules/checkout/components/payment-button/kosar-mar-leadva"
import { useSajatSor } from "@modules/checkout/components/penztar-uzenet/doboz"
import { StripeContext } from "@modules/checkout/components/payment-wrapper/stripe-wrapper"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { clx } from "@modules/common/components/ui"
import { HttpTypes } from "@medusajs/types"
import {
  unstable_rethrow,
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation"
import { useCallback, useContext, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  AszfMondat,
  useAszf,
} from "@modules/checkout/components/aszf-elfogadas"
import { PENZTAR_CTA_HELY } from "@modules/checkout/components/rendelesed"

const KICSI_CIM =
  "mb-1 text-[12px] font-medium uppercase leading-[16px] tracking-[1.8px] text-acr-slate"
const SOR = "text-[14px] leading-[22px] text-acr-ink"
// A v2: mondatkezdo cimke szerep, halvany (nem ritkitott nagybetu)
const KICSI_CIM_A2 = "mb-1 font-text text-label text-tk-muted"

/** Nothing is left to pay (Picasso, 2026-12-31): what covers it, and the sentence. The card's own title already says "payment method". */
function JovairasFizet({
  nev,
}: {
  nev: NonNullable<ReturnType<typeof jovairasNeve>>
}) {
  const t = useTranslate()
  return (
    <div className="flex flex-col">
      <p
        className={`${SOR} font-semibold`}
        data-testid="payment-method-summary"
      >
        {t(nev)}
      </p>
      {/* korall's text (0a1b0ee6): with the card paying all, nothing is paid on delivery */}
      <p className={SOR} data-testid="ajandekkartya-teljes-fedezet">
        {t(
          nev === "checkoutPayment.giftCard"
            ? "checkoutPayment.giftCardCoversAll"
            : "loyaltyPoints.coversAll",
        )}
      </p>
    </div>
  )
}

/** `ellenorzes` and `payment_intent` leave the address, so neither a reload nor the next step carries them. */
function cimTisztitasa() {
  const cim = new URL(window.location.href)
  if (!cim.searchParams.has("ellenorzes")) return
  cim.searchParams.delete("ellenorzes")
  cim.searchParams.delete("payment_intent")
  window.history.replaceState(null, "", cim)
}

const Payment = ({
  cart,
  availablePaymentMethods,
  engedelyezettModok,
  utanvetDijAjanlat = null,
  cardMinimum = null,
  vegyes = false,
  oldal = false,
  halasztott = false,
  visszateresMegerositve = false,
}: {
  /**
   * Minden kartyas fizetes a halasztott uton megy (acrobot 26333, A ut): a
   * valasztas a munkamenetet leveszi (`card-choose`), az intent a kattintaskor
   * keszul (`stripe-start`), az ASZF-rekord utan. A vegyes kosar mar igy ment.
   */
  halasztott?: boolean
  /**
   * A Figma szerinti fizetesi oldalon (209:3): a lap cime a kartyae, a
   * cselekvo gomb az osszesitobe kerul (`PENZTAR_CTA_HELY`), es az ASZF pipa
   * nelkul tiltva all. Nelkule a regi, lepesenkenti penztar viselkedese.
   */
  oldal?: boolean
  cart: HttpTypes.StoreCart
  /** A kosár vegyes: a Stripe ilyenkor a halasztott úton fizet (lásd lent). */
  vegyes?: boolean
  availablePaymentMethods: { id: string }[]
  /**
   * Amit a HATTER enged ennek a kosarnak, szerepekkel egyutt. A
   * `availablePaymentMethods` a regio kinalata, ami a szallitasi modrol semmit
   * nem tud -- a ketto metszete az, amit a vevo lathat.
   */
  engedelyezettModok: EngedelyezettFizetesiMod[]
  /**
   * Az utanvet dija, ha a vevo azt valasztana (a fizetesi opciok `cash_on_delivery_fee_offer`-e): az utanvet mod cime melle
   * irjuk ("+450 Ft"), mert a dij nem kosar-tetel (Balazs, 2026-12-14, 0a1b0ee6). 0 vagy null: nincs felirat.
   */
  utanvetDijAjanlat?: number | null
  /** Set only when what is left to pay is under what a card can pay: the card cannot be chosen then (card 653aa9cd). */
  cardMinimum?: number | null
  /** A lap tar nelkuli olvasasa szerint a 3DS visszateres a kosar mostani kartyas fizetesehez tartozik. */
  visszateresMegerositve?: boolean
}) => {
  const t = useTranslate()
  const a2 = useA2()
  const locale = useLocale()
  const { countryCode } = useParams()
  /*
    A FIZETES INDITASA ELOTT KET DOLOG A KOSARRA KERUL: a vevo nyelve (a
    levelek ezen mennek; hiba eseten nem allitja meg a fizetest, a rendeles
    magyar levelet kap) es az ASZF elfogadasa (ez megallit, ha elmarad).
  */
  const fizetesElott = async () => {
    await mentsRendelesiNyelvet(cart.id, locale)
    return rogzitsAszfElfogadast(cart.id)
  }
  const activeSession = cart.payment_collection?.payment_sessions?.find(
    (paymentSession) => paymentSession.status === "pending",
  )

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sajatSor = useSajatSor(error)
  const [paymentComplete, setPaymentComplete] = useState(false)
  /**
   * A DIJ A HATTER VALASZABOL JON, ES CSAK ONNAN. Nulla addig, amig a vegpont
   * nem mond mast -- a kirakat nem ir ki osszeget sajat talalgatasbol.
   */
  const [utanvetDij, setUtanvetDij] = useState(0)
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState(
    activeSession?.provider_id ?? "",
  )
  /*
    THE CHOICE FOLLOWS THE SESSION WHEN THE SESSION GOES (0a1b0ee6, measured on the test storefront 2026-12-14, image case F): a gift
    card covering part of the cart moves the total, the backend drops the cash-on-delivery session and its fee (#1050), but the
    option stayed marked here, so "Tovább" went on to a cash-on-delivery order without its fee. When the session this choice was
    made with is gone, the choice goes with it, and the customer picks again (the fee comes back with it). A choice made without a
    session (the mixed cart's card) is not touched; a session that changed provider elsewhere is followed.
  */
  const sessionProvider = activeSession?.provider_id ?? ""
  // adjusted while rendering, from the previous render's session (React's pattern for state that follows a prop)
  const [elozoSession, setElozoSession] = useState(sessionProvider)
  if (elozoSession !== sessionProvider) {
    setElozoSession(sessionProvider)
    if (sessionProvider) {
      setSelectedPaymentMethod(sessionProvider)
    } else {
      if (selectedPaymentMethod === elozoSession) setSelectedPaymentMethod("")
      setUtanvetDij(0)
    }
  }

  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const isOpen = oldal || searchParams.get("step") === "payment"
  const { elfogadva: aszfElfogadva } = useAszf()
  /*
    A GOMB HELYE AZ OSSZESITOBEN: a fizetesi resz rajzolja oda (portal), igy a
    Stripe kornyezete (Elements) es ez az allapot a gombbal marad. A hely a
    megjelenes utan derul ki; addig a gomb itt all.
  */
  const [ctaHely, setCtaHely] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (oldal) setCtaHely(document.getElementById(PENZTAR_CTA_HELY))
  }, [oldal])

  // a return the page did not confirm places nothing; the buyer is told the payment is being looked at
  // it goes once the buyer acts (another method, a press) or an error stands there
  const [varakozik, setVarakozik] = useState(
    () => searchParams.get("ellenorzes") === "1" && !visszateresMegerositve,
  )
  const [visszateroIntent] = useState(
    () => searchParams.get("payment_intent") ?? "",
  )

  /*
    A STRIPE-FIZETES ALLAPOTA (a keretek 477:*): a gomb jelzi, a panel mutatja.
    A 3DS utani visszateres (`payment-return`) az URL-ben hozza:
      ellenorzes=1          a bank jovahagyta, a leadas most jon ("Ellenőrzés…")
      redirect_status=failed a bank elutasitotta ("Próbáld újra")

    A CIM NEM ELEG A LEADASHOZ (b3ac8a37, merve a teszt bolton: utanvet
    valasztasa utan a cimben maradt `ellenorzes=1` Megrendel gomb nelkul
    leadta a rendelest). A lap donti el, tar nelkuli olvasasbol, hogy a
    visszateres a kosar mostani kartyas fizetesehez tartozik-e
    (`visszateresMegerositve`).
  */
  const [stripeAllapot, setStripeAllapot] = useState<StripeAllapot>(() =>
    searchParams.get("ellenorzes") === "1" && visszateresMegerositve
      ? "ellenorzes"
      : searchParams.get("redirect_status") === "failed"
        ? "elutasitva"
        : "alap",
  )

  /*
    AZ ELSO AG EDDIG NEMA VOLT, ES EZ KULON HIBA A HATAR-HIBA MELLETT.

    A hivas `await`-tel allt, `catch` NELKUL: ha a fizetesi munkamenet
    inditasa elhasalt, a felulet kivalasztottnak mutatta a modot, es a vevo
    semmilyen jelet nem kapott. A kudarc csak a KOVETKEZO lepesnel derult
    volna ki. Most ugyanoda ir, ahova a masik ag.
  */
  /**
   * A VALASZTAS HAROM LEPES, ES A SORREND KOTOTT.
   *
   * 1. munkamenet a valasztott szolgaltatoval -- a hatter EBBOL tudja meg,
   *    mire esett a valasztas. Dij-jelzo mezot nem kuldunk: az azt jelentene,
   *    hogy a kirakat mondja meg, mennyit kell fizetni.
   * 2. egyeztetes: felkerul az utanvet-dij, vagy lekerul, ha a vevo masra
   *    valtott. MINDEN modnal lefut, nem csak az utanvetnel -- kulonben egy
   *    utanvetrol kartyara valto vevonel a dij ottmaradna.
   * 3. ha a dij mozdult, a vegosszeg is mozdult, es a Medusa eldobja a
   *    munkamenetet. A valasz `valasztottSzerep: null` ertekkel EZT mondja
   *    meg, es ilyenkor ujra kell inditani -- most mar az uj vegosszegre.
   *
   * A harmadik lepes nelkul a lanc NEM HIBAZIK, csak elromlik: a vevo latna a
   * dijat, es a fizetese kozben tunne el alola a munkamenet.
   */
  // a card button's own state: it only changes when the buyer presses
  const gombAllapot = (uj: StripeAllapot) => {
    setVarakozik(false)
    setStripeAllapot(uj)
  }

  const setPaymentMethod = async (method: string) => {
    setError(null)
    setVarakozik(false)
    setSelectedPaymentMethod(method)
    setUtanvetDij(0)
    setStripeAllapot("alap")

    /*
      A VEGYES KOSAR STRIPE-FIZETESE MEG NEM INDIT FIZETEST: a kosar bontasa es
      a kozos PaymentIntent a leadaskor keszul. A hatter MOST leveszi a korabbi
      munkamenetet es az utanvet-dijat (`card-choose`), mert a leado gomb a
      redesign ota ugyanebben a lepesben all (a keretek szerint), es a mezo
      alatt mar a kartyaval fizetendo osszegnek kell latszania. Minden mas
      modnak MOST kell a munkamenet: a Stripe mezo abbol kapja a titkat.
    */
    if (stripeKozosE(method)) {
      try {
        const eredmeny = await valasszKartyatVegyesKosarra(cart.id)
        if (!eredmeny.ok) {
          setError(hibaSzoveg(t, eredmeny))
          return
        }
        router.refresh()
      } catch {
        setError(t("checkoutPayment.errPaymentFailed"))
      }
      return
    }

    try {
      const inditas = await initiatePaymentSession(cart, {
        provider_id: method,
      })

      if (!inditas.ok) {
        setError(hibaSzoveg(t, inditas))
        return
      }

      const egyeztetes = await egyeztesdAzUtanvetDijat(cart.id)

      if (!egyeztetes.ok) {
        setError(hibaSzoveg(t, egyeztetes))
        return
      }

      if (egyeztetes.valasztottSzerep === null) {
        const ujrainditas = await initiatePaymentSession(cart, {
          provider_id: method,
        })

        if (!ujrainditas.ok) {
          setError(hibaSzoveg(t, ujrainditas))
          return
        }
      }

      setUtanvetDij(egyeztetes.dij)
      /*
        A DIJ SOR A KOSARON KELETKEZIK, tehat a szerver-komponensek adata
        elavult: az osszegzo a dij nelkuli vegosszeget mutatna. A frissites
        ujraolvastatja oket.
      */
      router.refresh()
    } catch {
      setError(t("checkoutPayment.errPaymentFailed"))
    }
  }

  // Stripe publikus kulcs nelkul a kartyamezo nem toltodne be: a mod akkor
  // nem jelenik meg (`stripe-kulcs.ts`).
  const megjelenitheto = engedelyezettFizetesiModok(
    availablePaymentMethods,
    engedelyezettModok,
  ).filter((mod) => STRIPE_PUBLIKUS_KULCS || !isStripeLike(mod.id))

  /*
    VEGYES KOSÁR STRIPE-PAL (Balázs 2026-10-01, 1-es út): a kártyamező
    halasztott (a burok adja), munkamenet itt nem indul; a kosár bontása és a
    két rendelés közös fizetése a leadáskor jön (`StripeKozosGomb`).
  */
  function stripeKozosE(mod: string) {
    return (vegyes || halasztott) && isStripeLike(mod)
  }
  // a gift card or points that pay everything leave no payment step at all, so the rule is about what is left
  const cardBlocked = !jovairassalFizetve(cart) && cardMinimum != null
  const stripeKozosValasztva =
    !cardBlocked && stripeKozosE(selectedPaymentMethod)

  /**
   * A CIMKE A SZEREPBOL JON, NEM AZ AZONOSITOBOL.
   *
   * A `paymentInfoMap` a Medusa-sablon terkepe, es a sajat szolgaltatonk nincs
   * benne: azon az uton a vevo a nyers `pp_acropora_cod` szoveget olvasna a
   * radiogomb mellett. A szerep viszont megerkezik a hatter valaszaban, es az
   * mondja meg, MIT valaszt a vevo. A terkep tovabbra is ott all mogotte, hogy
   * a beepitett szolgaltatok ikonja megmaradjon.
   */
  const cimkek = {
    ...paymentInfoMap,
    ...Object.fromEntries(
      megjelenitheto.map((mod) => [
        mod.id,
        {
          title: fizetesiModCimke(mod, t),
          icon: paymentInfoMap[mod.id]?.icon ?? <CreditCard />,
        },
      ]),
    ),
  }

  // az ajándékkártya vagy a pont mindent fizet: nincs fizetési lépés (495c0007; a starter `gift_cards` mezője a Medusa 2-ben nincs)
  const creditName = jovairasNeve(cart)
  const paidByCredit = !!creditName

  const paymentReady = (activeSession && szallitasKesz(cart)) || paidByCredit

  /**
   * Az ellenorzes lepesenek cime. A `fizetes` jelzes minden mas modnal LE KELL
   * KERULJON: a bankkartya leado gombja a redesign ota a fizetesi lepesben
   * all, az ellenorzesre csak a tobbi mod jut.
   */
  const ellenorzesUrl = () => {
    const params = new URLSearchParams(searchParams)
    params.set("step", "review")
    params.delete("fizetes")
    params.delete("ellenorzes")
    params.delete("payment_intent")
    return params.toString()
  }

  const createQueryString = useCallback(
    (name: string, value: string) => {
      const params = new URLSearchParams(searchParams)
      params.set(name, value)

      return params.toString()
    },
    [searchParams],
  )

  const handleEdit = () => {
    router.push(pathname + "?" + createQueryString("step", "payment"), {
      scroll: false,
    })
  }

  const handleSubmit = async () => {
    setIsLoading(true)
    try {
      // a fizetesi oldalon az ASZF a kosarra kerul, mielott tovabblepunk
      if (oldal) {
        const rogzites = await fizetesElott()
        if (!rogzites.ok) {
          setError(hibaSzoveg(t, rogzites))
          return
        }
      }
      // a kártya mindent fizet: nincs választott mód és nincs munkamenet, amit nyitni lehetne (a teszten 2026-12-25-én a gomb
      // üres `provider_id`-vel indított, és a vevő nem tudott tovább lépni)
      const shouldInputPaymentDetails =
        !paidByCredit && isStripeLike(selectedPaymentMethod) && !activeSession

      const checkActiveSession =
        activeSession?.provider_id === selectedPaymentMethod

      if (!paidByCredit && !checkActiveSession) {
        /*
          A HIBA A MUVELET VALASZABOL JON, NEM A KIVETELBOL. Produkcioban a
          Next a szerver-muveletbol DOBOTT hiba uzenetet lecsereli egy
          altalanos angol mondatra (#371); egy VISSZAADOTT ertek atmegy.

          ES A VISSZATERES ITT LENYEGI: sikertelen inditas utan NEM szabad
          tovabblepni a „review" lepesre, mert ott mar nincs mit fizetni.
        */
        const eredmeny = await initiatePaymentSession(cart, {
          provider_id: selectedPaymentMethod,
        })

        if (!eredmeny.ok) {
          setError(hibaSzoveg(t, eredmeny))
          return
        }
      }

      if (!shouldInputPaymentDetails) {
        return router.push(pathname + "?" + ellenorzesUrl(), {
          scroll: false,
        })
      }
    } catch {
      /*
        AMI IDE ESIK, AZ MAR NEM A MUVELET VALASZA, HANEM EGY DOBAS. Annak az
        uzenetet produkcioban ugyis lecsereltek, tehat kiirni FELREVEZETO
        lenne: a sajat mondatunk megy ki helyette.
      */
      setError(t("checkoutPayment.errPaymentFailed"))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    setError(null)
  }, [isOpen])

  /*
    A 3DS UTANI ELLENORZES (477:619 / 477:1217): a `payment-return` utvonal mar
    ellenorizte, hogy a visszaterites ehhez a kosarhoz es munkamenethez
    tartozik, es hogy a bank jovahagyta. A leadas itt jon, a vevo pedig addig a
    "Fizetés ellenőrzése…" allapotot latja, nem a sima penztarat. Siker eseten
    a `placeOrder` atiranyit a visszaigazolo lapra; ha visszater, az kudarc.
  */
  const ellenorzesFut = useRef(false)

  useEffect(() => {
    if (varakozik) cimTisztitasa()
  }, [varakozik])

  useEffect(() => {
    if (stripeAllapot !== "ellenorzes" || ellenorzesFut.current) {
      return
    }
    ellenorzesFut.current = true
    // nobody pressed: only this cart, and only for the payment the bank page confirmed (the server compares under its lock)
    placeOrder(cart.id, String(countryCode), {
      megerositettKartya: true,
      gombNelkul: { paymentIntent: visszateroIntent },
    })
      .then((eredmeny) => {
        if (!eredmeny.ok) {
          // until here a reload repeats the same check; after a refusal it must not
          cimTisztitasa()
          setError(hibaSzoveg(t, eredmeny))
          setStripeAllapot("alap")
        }
      })
      .catch(async (hiba) => {
        unstable_rethrow(hiba)
        // a valasz veszhetett el: a kosar lehet mar rendeles, akkor a visszaigazolasra visz
        const allas = await kosarMarLeadva(String(countryCode))
        if (allas.leadva) {
          if (allas.hiba) setError(hibaSzoveg(t, allas.hiba))
          return
        }
        cimTisztitasa()
        setError(t("checkoutPayment.errOrderFailed"))
        setStripeAllapot("alap")
      })
  }, [stripeAllapot, t, countryCode, cart.id, visszateroIntent])

  /** Az "Egy fizetés" sor: mindig a kosar teljes fizetendo osszege. */
  const egyFizetes = t(
    vegyes && stripeKozosValasztva
      ? "checkoutPayment.onePaymentBoth"
      : "checkoutPayment.onePayment",
    {
      amount: convertToLocale({
        amount: cart.total ?? 0,
        currency_code: cart.currency_code,
      }),
    },
  )
  const stripeValasztva =
    isStripeLike(selectedPaymentMethod) && !paidByCredit && !cardBlocked
  /*
    A GOMB A STRIPE KORNYEZETEBEN ELHET CSAK (`useStripe`). A nem bontott
    kosarnal a munkamenet a valasztas UTAN keszul el, es a burok csak akkor
    adja az Elements-et; addig egy letiltott helyorzo all a helyen.
  */
  const stripeKesz = useContext(StripeContext)
  // a hiányzó fizetés itt nem hiány: ez a lap a fizetés lépése
  const hianyzik = hianyzoLepes(cart)
  const elobbKell = hianyzik === "payment" ? null : hianyzik

  /*
    A CSELEKVO GOMB BLOKKJA. Oldal-modban az osszesitobe kerul, a valasztott
    mod cimkejevel ("Fizetés: Bankkártya"), es az ASZF pipa nelkul tiltva all.
  */
  const nemElfogadva = oldal && !aszfElfogadva
  /*
    A SZURKE "TOVABB" GOMB MEGMONDJA, MIERT SZURKE (Picasso 73067): az A v2-ben az ÁSZF-pipa hianya NEM `disabled` (az nem kattinthato, nem mond semmit), hanem `aria-disabled`: a kattintas a jelolonegyzetre gorget, arra
    fokuszal, es kiirja, mit kell tenni. A tobbi ok (nincs mod, nincs kesz kartya) marad `disabled`. A regi oldal valtozatlan.
  */
  const aszfAkadaly = a2 && nemElfogadva
  const [aszfJelzes, setAszfJelzes] = useState(false)
  const aszfraUgrik = () => {
    setAszfJelzes(true)
    const doboz = document.querySelector('[data-testid="aszf-negyzet"]')
    doboz?.scrollIntoView({ behavior: "smooth", block: "center" })
    ;(
      document.querySelector('[data-testid="aszf-pipa"]') as HTMLElement | null
    )?.focus({ preventScroll: true })
  }
  // a fizetesi oldalon a pipa a kosarra kerul, mielott barmilyen fizetes indul
  const aszfRogzites = oldal ? fizetesElott : undefined
  // A v2: a kartyas leado gomb is a kozos narancs fo-gomb (BTN_PRIMARY az `A2Button`-bol), nem a regi sargarez negyszog
  const ctaOsztaly = a2
    ? oldal
      ? "w-full"
      : "w-full small:w-auto small:min-w-[260px]"
    : oldal
      ? `${STRIPE_CTA_OSZTALY} small:!w-full small:!min-w-0`
      : STRIPE_CTA_OSZTALY
  const gombBlokk = (tartalom: React.ReactNode) =>
    oldal && ctaHely ? createPortal(tartalom, ctaHely) : tartalom

  return (
    <div
      className={
        oldal
          ? undefined
          : a2
            ? `${KARTYA} p-4 small:p-6`
            : "border border-acr-line bg-acr-white px-4 py-5 small:px-6 small:py-6"
      }
    >
      <div
        className={clx("mb-4 flex flex-row items-center justify-between", {
          hidden: oldal,
        })}
      >
        <h2
          className={clx(
            a2
              ? "flex flex-row items-center gap-x-2 font-text text-h2 text-tk-ink"
              : "flex flex-row items-center gap-x-2 text-[22px] font-normal leading-[28px] text-acr-ink small:text-[26px] small:leading-[32px]",
            {
              "pointer-events-none select-none opacity-50":
                !isOpen && !paymentReady,
            },
          )}
        >
          {t("checkoutPayment.paymentLabel")}
          {!isOpen && paymentReady && <CheckCircleSolid />}
        </h2>
        {!isOpen && paymentReady && (
          <button
            onClick={handleEdit}
            className={
              a2
                ? `${LINK} inline-flex min-h-[var(--touch)] items-center font-text text-body`
                : "inline-flex min-h-[var(--touch)] items-center text-[14px] font-medium leading-[22px] text-acr-ocean underline"
            }
            data-testid="edit-payment-button"
          >
            {t("checkoutPayment.edit")}
          </button>
        )}
      </div>
      <div>
        <div className={isOpen ? "block" : "hidden"}>
          {/*
            A 3DS UTANI ELLENORZES (477:619 / 477:1217): a munkamenet ekkor mar
            nem "pending", tehat a kartyamezo nem allna; a panel onalloan all,
            a gomb "Ellenőrzés…", es a leadas a fenti hatasban fut.
          */}
          {stripeAllapot === "ellenorzes" && (
            <div
              className="relative mb-3 min-h-[180px] border border-acr-line bg-acr-white"
              data-testid="stripe-ellenorzes-blokk"
            >
              <StripeAllapotPanel allapot="ellenorzes" />
            </div>
          )}
          {stripeAllapot === "ellenorzes" && (
            <Button size="large" className="mt-4" disabled aria-busy>
              {stripeGombFelirat("ellenorzes", t)}
            </Button>
          )}
          {stripeAllapot !== "ellenorzes" &&
            !paidByCredit &&
            megjelenitheto.length > 0 && (
              <>
                <RadioGroup
                  value={selectedPaymentMethod}
                  onChange={(value: string) => setPaymentMethod(value)}
                >
                  {megjelenitheto.map((paymentMethod) => (
                    <div key={paymentMethod.id}>
                      {isStripeLike(paymentMethod.id) ? (
                        <StripePaymentContainer
                          paymentProviderId={paymentMethod.id}
                          selectedPaymentOptionId={
                            cardBlocked ? "" : selectedPaymentMethod
                          }
                          disabled={cardBlocked}
                          paymentInfoMap={cimkek}
                          setError={setError}
                          setPaymentComplete={setPaymentComplete}
                          egyFizetes={egyFizetes}
                          allapot={
                            <StripeAllapotPanel allapot={stripeAllapot} />
                          }
                          express={
                            oldal && stripeKesz ? (
                              <ExpressFizetes
                                cart={cart}
                                elotte={aszfRogzites}
                                vegyes={!!stripeKozosValasztva}
                                tiltva={nemElfogadva}
                                onAllapot={gombAllapot}
                                onHiba={setError}
                              />
                            ) : undefined
                          }
                        />
                      ) : (
                        <PaymentContainer
                          paymentInfoMap={cimkek}
                          paymentProviderId={paymentMethod.id}
                          selectedPaymentOptionId={selectedPaymentMethod}
                          felar={
                            paymentMethod.role === "COD" && utanvetDijAjanlat
                              ? t("checkoutPayment.codSurcharge", {
                                  amount: convertToLocale({
                                    amount: utanvetDijAjanlat,
                                    currency_code: cart.currency_code,
                                  }),
                                })
                              : undefined
                          }
                          alcim={
                            fizetesiModAlcim(paymentMethod, t) ??
                            // az utanvet felirata a KIVALASZTOTT szallitasi modhoz igazodik (Balazs 2026-12-14, cd3f0912)
                            (paymentMethod.role === "COD"
                              ? utanvetAlcim(cart.shipping_methods?.[0], t)
                              : undefined)
                          }
                        />
                      )}
                    </div>
                  ))}
                </RadioGroup>
                {cardBlocked &&
                  megjelenitheto.some((mod) => isStripeLike(mod.id)) && (
                    <p
                      className={clx(SOR, "mt-1")}
                      data-testid="card-below-minimum"
                    >
                      {t(
                        megjelenitheto.some((mod) => !isStripeLike(mod.id))
                          ? "checkoutPayment.cardBelowMinimumOtherMethod"
                          : "checkoutPayment.cardBelowMinimumNoMethod",
                        {
                          amount: convertToLocale({
                            amount: cardMinimum!,
                            currency_code: cart.currency_code,
                          }),
                        },
                      )}
                    </p>
                  )}
                {/* a card covering part of the cart covers the cash-on-delivery fee too, up to its balance (#1046; korall's text, 0a1b0ee6) */}
                {!!ajandekkartyaJovairas(cart) &&
                  megjelenitheto.some((mod) => mod.role === "COD") && (
                    <p
                      className={clx(SOR, "mt-1")}
                      data-testid="utanvet-ajandekkartya"
                    >
                      {t("checkoutPayment.codGiftCardPartial")}
                    </p>
                  )}
              </>
            )}

          {/*
            AZ URES LISTA NEM URES KEPERNYO.

            Eddig a `&&` miatt SEMMI nem jelent meg: a vevo egy cim nelkuli,
            letiltott gombos lepest latott, es nem tudta, rajta mulik-e. Ez az
            allapot valodi lehet (STRIPE_API_KEY nelkul a bankkartyas szerephez
            nincs szolgaltato), tehat nem elmeleti ag.
          */}
          {!paidByCredit && !elobbKell && megjelenitheto.length === 0 && (
            <p className={SOR} data-testid="nincs-fizetesi-mod">
              {t("checkoutPayment.noMode")}
            </p>
          )}

          {creditName && <JovairasFizet nev={creditName} />}

          {/*
            A DIJ CSAK AKKOR JELENIK MEG, HA A VEGPONT NEM NULLAT ADOTT.

            A kodban allo 450 forintos tartalek a HATTERE, nem a kirakate: ha
            a beallitasi sor hianyzik, a hatter dont rola es a valaszaban
            kuldi. Egy itt kiirt szam sajat talalgatas lenne, es penzrol.
          */}
          {utanvetDij > 0 && (
            <p className={clx(SOR, "mt-4")} data-testid="utanvet-dij">
              {t("checkoutPayment.codFee", {
                amount: convertToLocale({
                  amount: utanvetDij,
                  currency_code: cart.currency_code,
                }),
              })}
            </p>
          )}

          {varakozik && !error && (
            <p
              role="status"
              className="mt-3 text-[14px] leading-[20px] text-acr-ink"
              data-testid="fizetes-ellenorzese-folyamatban"
            >
              {t("checkoutPayment.returnBeingChecked")}
            </p>
          )}
          <ErrorMessage
            error={sajatSor}
            data-testid="payment-method-error-message"
          />

          {/*
            A BANKKARTYA LEADO GOMBJA A FIZETESI LEPESBEN ALL (a keretek
            szerint: a mezo, a bizalmi mondat es a megrendel gomb egy
            nezetben). Mobilon a kepernyo aljara ragad, a fizetendo osszeggel;
            a helyfoglalo alatta azert van, hogy a ragado sav ne takarja el az
            oldal aljat. A tobbi mod utja (Tovább az ellenőrzéshez) valtozatlan.
          */}
          {stripeAllapot === "ellenorzes"
            ? null
            : elobbKell
              ? gombBlokk(<HianyzoLepes lepes={elobbKell} />)
              : stripeValasztva && isOpen
                ? gombBlokk(
                    <>
                      {oldal ? (
                        <p
                          className="flex items-center gap-2 border-l-2 border-acr-heritage bg-acr-mist px-3 py-2 text-[13px] text-acr-slate"
                          data-testid="valasztott-fizetes"
                        >
                          {t("checkoutPayment.paymentLabel")}
                          <span className="font-medium text-acr-ink">
                            {t("checkoutPayment.cardShort")}
                          </span>
                        </p>
                      ) : (
                        <div className="mt-6">
                          <AszfMondat />
                        </div>
                      )}
                      <div
                        className={clx(
                          a2
                            ? "fixed inset-x-0 bottom-0 z-40 flex items-center gap-x-4 border-t border-tk-line bg-tk-surface px-4 py-3 small:static small:border-0 small:bg-transparent small:p-0"
                            : "fixed inset-x-0 bottom-0 z-40 flex items-center gap-x-4 border-t border-acr-line bg-acr-white px-4 py-3 small:static small:border-0 small:bg-transparent small:p-0",
                          !oldal && "small:mt-4",
                        )}
                        data-testid="stripe-cta-sav"
                      >
                        <div className="min-w-0 flex-1 small:hidden">
                          <p className="text-[12px] leading-[16px] text-acr-slate">
                            {t("checkoutPayment.cardShort")}
                          </p>
                          <p className="text-[16px] font-semibold leading-[22px] text-acr-ink">
                            {convertToLocale({
                              amount: cart.total ?? 0,
                              currency_code: cart.currency_code,
                            })}
                          </p>
                        </div>
                        <div
                          className={clx(
                            "flex-1",
                            oldal ? "small:w-full" : "small:flex-none",
                          )}
                        >
                          {!stripeKesz ? (
                            <Button
                              size="large"
                              disabled
                              className={ctaOsztaly}
                              data-testid="submit-order-button"
                            >
                              {stripeGombFelirat("alap", t)}
                            </Button>
                          ) : stripeKozosValasztva ? (
                            <StripeKozosGomb
                              cart={cart}
                              elotte={aszfRogzites}
                              notReady={nemElfogadva && !aszfAkadaly}
                              aszfAkadaly={aszfAkadaly}
                              onAszfAkadaly={aszfraUgrik}
                              data-testid="submit-order-button"
                              onAllapot={gombAllapot}
                              kezdoAllapot={stripeAllapot}
                              className={ctaOsztaly}
                            />
                          ) : (
                            <StripePaymentButton
                              cart={cart}
                              elotte={aszfRogzites}
                              notReady={
                                !activeSession || (nemElfogadva && !aszfAkadaly)
                              }
                              aszfAkadaly={aszfAkadaly}
                              onAszfAkadaly={aszfraUgrik}
                              data-testid="submit-order-button"
                              onAllapot={gombAllapot}
                              kezdoAllapot={stripeAllapot}
                              className={ctaOsztaly}
                            />
                          )}
                        </div>
                      </div>
                      {aszfAkadaly ? (
                        // A v2: a teendo a kattintas UTAN jelenik meg (a gomb szurke, es megmondja, miert), olvashato meretben
                        aszfJelzes ? (
                          <p
                            role="alert"
                            className="font-text text-small text-tk-ink"
                            data-testid="aszf-jelzes"
                          >
                            {t("checkoutPayment.aszfPrompt")}
                          </p>
                        ) : null
                      ) : nemElfogadva ? (
                        <p
                          className="text-[12px] text-acr-slate"
                          data-testid="aszf-hianyzik"
                        >
                          {t("checkoutPayment.aszfMissing")}
                        </p>
                      ) : null}
                      <div
                        className="h-[76px] small:hidden"
                        aria-hidden="true"
                      />
                    </>,
                  )
                : gombBlokk(
                    <>
                      <Button
                        size="large"
                        className={oldal ? "w-full" : "mt-6"}
                        onClick={aszfAkadaly ? aszfraUgrik : handleSubmit}
                        isLoading={isLoading}
                        aria-disabled={aszfAkadaly || undefined}
                        disabled={
                          (nemElfogadva && !aszfAkadaly) ||
                          (!paidByCredit &&
                            isStripeLike(selectedPaymentMethod) &&
                            !paymentComplete) ||
                          (cardBlocked &&
                            isStripeLike(selectedPaymentMethod)) ||
                          (!selectedPaymentMethod && !paidByCredit)
                        }
                        data-testid="submit-payment-button"
                      >
                        {t("checkoutPayment.toReview")}
                      </Button>
                      {aszfAkadaly && aszfJelzes ? (
                        <p
                          role="alert"
                          className="mt-2 font-text text-small text-tk-ink"
                          data-testid="aszf-jelzes"
                        >
                          {t("checkoutPayment.aszfPrompt")}
                        </p>
                      ) : null}
                    </>,
                  )}
        </div>

        <div className={isOpen ? "hidden" : "block"}>
          {cart && paymentReady && activeSession ? (
            <div className="grid grid-cols-1 gap-4 small:grid-cols-2">
              <div className="flex flex-col">
                <p className={a2 ? KICSI_CIM_A2 : KICSI_CIM}>
                  {t("checkoutPayment.summaryMode")}
                </p>
                <p className={SOR} data-testid="payment-method-summary">
                  {cimkek[activeSession?.provider_id]?.title ||
                    activeSession?.provider_id}
                </p>
              </div>
            </div>
          ) : creditName ? (
            <JovairasFizet nev={creditName} />
          ) : null}
        </div>
      </div>
    </div>
  )
}

export default Payment
