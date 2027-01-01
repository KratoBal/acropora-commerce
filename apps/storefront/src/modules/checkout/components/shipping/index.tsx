"use client"
import { useA2 } from "@modules/common/a2-context"
import { KARTYA, LINK } from "@modules/common/megjelenes"
import { Radio, RadioGroup } from "@headlessui/react"
import {
  applyPromotions,
  mentsMegjegyzeseket,
  mentsSzallitasiTelefont,
  setShippingMethod,
} from "@lib/data/cart"
import { lepesCim } from "@lib/util/lepes-cim"
import { calculatePriceForShippingOption } from "@lib/data/fulfillment"
import {
  searchFoxpostPickupPoints,
  searchGlsPickupPoints,
  searchMplPickupPoints,
} from "@lib/data/csomagpont"
import {
  type CsomagpontKereses,
  foxpostSzallitasiAdat,
  foxpostTiltvaSzoveg,
  glsSzallitasiAdat,
  mplSzallitasiAdat,
  type GlsPontMod,
  type MplPontMod,
} from "@lib/util/csomagpont"
import type { Locale } from "@lib/i18n/locale"
import { useLocale, useTranslate } from "@lib/i18n/use-translate"
import {
  boltiAtvetelTiltvaSzoveg,
  mindenAtvetelLetiltott,
} from "@lib/util/bolti-atvetel"
import { GLS_LOGO, szallitasiSor } from "@lib/util/gls"
import { megjegyzesekKosarbol, megjegyzesValtozas } from "@lib/util/megjegyzes"
import { arSzoveg } from "@lib/util/ar-szoveg"
import {
  elesettKodok,
  emlekezettKodok,
  ujraAlkalmazandoKodok,
} from "@lib/util/kupon-emlek"
import { orszagNev, varosSor } from "@lib/util/penztar-cim"
import { CheckCircleSolid, Loader } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import CsomagpontValaszto, {
  listaSzovegek,
} from "@modules/checkout/components/csomagpont-valaszto"
import FoxpostLogo from "@modules/checkout/components/foxpost-logo"
import FoxpostValaszto, {
  type FoxpostKivalasztott,
} from "@modules/checkout/components/foxpost-valaszto"
import ErrorMessage from "@modules/checkout/components/error-message"
import GlsValaszto, {
  type GlsKivalasztott,
} from "@modules/checkout/components/gls-valaszto"
import RendelesMegjegyzes from "@modules/checkout/components/rendeles-megjegyzes"
import {
  PenztarGomb,
  PenztarMezo,
  PenztarRadioJelolo,
} from "@modules/checkout/components/penztar-mezo"
import { boltiAtvetelAlcim } from "@lib/ceg"
import { clx } from "@modules/common/components/ui"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import {
  olvasElovalasztast,
  torolElovalasztast,
} from "@lib/util/szallitas-eloval"
import {
  bongeszoTarolo,
  megerositettMod,
  mentMegerositest,
} from "@lib/util/szallitas-megerosites"
import {
  hasznalhatoTelefon,
  kosarTelefonja,
} from "@lib/util/szallitasi-telefon"
import { kosarTetelUjjlenyomat } from "@lib/util/kosar-tetelek"
import { modKartya } from "./szallitasi-sor"

const PICKUP_OPTION_ON = "__PICKUP_ON"
const PICKUP_OPTION_OFF = "__PICKUP_OFF"

type ShippingProps = {
  cart: HttpTypes.StoreCart
  availableShippingMethods: HttpTypes.StoreCartShippingOption[] | null
  /**
   * A Foxpost-mod azonositoja (`GET /store/foxpost`). Ennel a modnal a
   * kivalasztas a csomagpont-valasztot nyitja meg: pont nelkul a hatter a
   * modot elutasitja.
   */
  foxpostOptionId?: string | null
  /** A GLS csomagpontos modok (`GET /store/gls`); ugyanigy valasztot nyitnak. */
  glsOptions?: GlsPontMod[]
  /** A GLS hazhoz szallito modok (`GET /store/gls`): a soruk GLS-logot kap. */
  glsHomeOptions?: GlsPontMod[]
  /** Az MPL pontos modjai (`GET /store/mpl`, 0588e52b): Postapont vagy automata, valasztot nyitnak. */
  mplOptions?: MplPontMod[]
  /** Az MPL hazhoz szallito modja (`GET /store/mpl`): a sora az MPL nevet kapja. */
  mplHomeOptions?: { option_id: string }[]
  /**
   * A tetel neve, ami miatt a FOXPOST nem jar (Foxpost-prompt 7.5,
   * `foxpostTiltottTetel`); `null`, ha jar, vagy nem tudjuk megnevezni.
   */
  foxpostTiltottTetel?: string | null
  /** Van a kosarban csak rendelesre jovo tetel (`varRendelesreTetel`): a modok napszam helyett azt irjak, hogy ertesitunk. */
  rendelesre?: boolean
  /**
   * A kosar csak csomagboltba mehet GLS csomagponton (a82ed229,
   * `csakCsomagboltOsztaly`): egy tetele nem fer automataba.
   */
  csakCsomagbolt?: boolean
  /**
   * V2.5 B: a tetelek neve, amelyekbol nincs keszlet a bolti atvetel helyen
   * (`GET /store/pickup-shortage`); `null`, ha nem tudjuk megnevezni.
   */
  boltiHiany?: string[] | null
}

/** Egy csomagpontos mod: kinel, hogyan keres, es milyen adatot kuld a modhoz. */
type PontMod = {
  szolgaltato: string
  kereso: (kereses: string) => Promise<CsomagpontKereses>
  adat: (pontId: string) => Record<string, unknown>
  adatKulcs: "foxpost_pickup_point" | "gls_pickup_point" | "mpl_pickup_point"
}

function formatAddress(
  address: HttpTypes.StoreCartAddress | undefined,
  locale: Locale,
) {
  if (!address) {
    return ""
  }

  return [
    [address.address_1, address.address_2].filter(Boolean).join(", "),
    varosSor(address.postal_code, address.city),
    orszagNev(address.country_code, locale),
  ]
    .filter(Boolean)
    .join(", ")
}

const Shipping: React.FC<ShippingProps> = ({
  cart,
  availableShippingMethods,
  foxpostOptionId = null,
  glsOptions = [],
  glsHomeOptions = [],
  mplOptions = [],
  mplHomeOptions = [],
  foxpostTiltottTetel = null,
  rendelesre = false,
  csakCsomagbolt = false,
  boltiHiany = null,
}) => {
  const t = useTranslate()
  const a2 = useA2()
  const locale = useLocale()
  // CSOMAGPONTOS MODOK, EGY HELYEN: a Foxpost es a GLS ugyanigy viselkedik
  // (Balazs, 2026-09-29: a ket valaszto amennyire lehet, egyforma legyen).
  const pontModok = new Map<string, PontMod>()
  if (foxpostOptionId) {
    pontModok.set(foxpostOptionId, {
      szolgaltato: "Foxpost",
      kereso: (q) => searchFoxpostPickupPoints(q),
      adat: foxpostSzallitasiAdat,
      adatKulcs: "foxpost_pickup_point",
    })
  }
  for (const gls of glsOptions) {
    pontModok.set(gls.option_id, {
      szolgaltato: "GLS",
      kereso: (q) =>
        searchGlsPickupPoints(q, gls.option_id, 20, locale, cart?.id),
      adat: glsSzallitasiAdat,
      adatKulcs: "gls_pickup_point",
    })
  }
  for (const mpl of mplOptions) {
    pontModok.set(mpl.option_id, {
      szolgaltato: "MPL",
      kereso: (q) => searchMplPickupPoints(q, mpl.option_id),
      adat: mplSzallitasiAdat,
      adatKulcs: "mpl_pickup_point",
    })
  }
  const [isLoading, setIsLoading] = useState(false)
  const [isLoadingPrices, setIsLoadingPrices] = useState(true)

  const [showPickupOptions, setShowPickupOptions] =
    useState<string>(PICKUP_OPTION_OFF)
  const [calculatedPricesMap, setCalculatedPricesMap] = useState<
    Record<string, number>
  >({})
  const [error, setError] = useState<string | null>(null)
  const [kuponUzenet, setKuponUzenet] = useState<string | null>(null)
  const [megjegyzesek, setMegjegyzesek] = useState(() =>
    megjegyzesekKosarbol(cart.metadata),
  )
  /*
    A SZALLITASI MOD CSAK AKKOR VALASZTOTT, HA A VEVO KIVALASZTOTTA (Balazs 2026-12-16 19:25, acrobot 75523/75530: "mindenhol a gombot nyomtam", es egy szallitasi mod elore ki volt jelolve, amit
    nem o valasztott). A kosarban allo mod nem bizonyitek: egy korabbi munkamenet, egy teszt vagy a kosar lap elovalasztasa is odarakhatta. Indulaskor tehat NINCS kijelolt mod; a bongeszo
    munkamenet megerositese (`szallitas-megerosites`: a vevo kivalasztotta, es a kosar modja ugyanaz) allitja vissza a kijelolest. Megerositetlen mod mellett a "Tovabb" nem enged, es a fizetesi
    lepes (a fizetesi OLDAL) a szallitasi lepesre ugrik vissza: ezt a `szallitas-megerosites-vedo` vegzi, mert a fizetesi oldal nem rajzolja ezt a komponenst.
  */
  const kosarModOpcio =
    cart.shipping_methods?.at(-1)?.shipping_option_id || null
  const [shippingMethodId, setShippingMethodId] = useState<string | null>(null)
  // a kosarban all mod, de ebben a lapban nincs ra megerosites: a lepes megmondja, miert ker ujra valasztast (48a20b3c)
  const [ujraKell, setUjraKell] = useState(false)
  const tetelUjjlenyomat = kosarTetelUjjlenyomat(cart.items)

  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  useEffect(() => {
    let megerositett: string | null = null
    try {
      megerositett = megerositettMod(
        bongeszoTarolo(),
        cart.id,
        kosarModOpcio,
        tetelUjjlenyomat,
      )
    } catch {
      // nincs tarolo: nincs megerosites
    }
    setShippingMethodId((elozo) => elozo ?? megerositett)
    setUjraKell(!!kosarModOpcio && !megerositett)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart.id, kosarModOpcio])

  const isOpen = searchParams.get("step") === "delivery"

  const _shippingMethods = availableShippingMethods?.filter(
    (sm) =>
      (
        sm as unknown as {
          service_zone?: {
            fulfillment_set?: {
              type?: string
              location?: { address: HttpTypes.StoreCartAddress }
            }
          }
        }
      ).service_zone?.fulfillment_set?.type !== "pickup",
  )

  const _pickupMethods = availableShippingMethods?.filter(
    (sm) =>
      (
        sm as unknown as {
          service_zone?: {
            fulfillment_set?: {
              type?: string
              location?: { address: HttpTypes.StoreCartAddress }
            }
          }
        }
      ).service_zone?.fulfillment_set?.type === "pickup",
  )

  const hasPickupOptions = !!_pickupMethods?.length
  // V2.5 B: ha a Medusa minden bolti atvetelt letiltott, a mod kartyaja sem valaszthato, es megmondja, miert
  const atvetelLetiltva = mindenAtvetelLetiltott(availableShippingMethods)
  // az üzleti átvétel sora a legolcsóbb üzlet árát mutatja (ha egyiknek sincs ára, semmit)
  const raktarArak = (_pickupMethods ?? [])
    .map((m) => m.amount)
    .filter((a): a is number => typeof a === "number")
  const raktarAr = raktarArak.length ? Math.min(...raktarArak) : null

  useEffect(() => {
    setIsLoadingPrices(true)

    if (_shippingMethods?.length) {
      const promises = _shippingMethods
        .filter((sm) => sm.price_type === "calculated")
        .map((sm) => calculatePriceForShippingOption(sm.id, cart.id))

      if (promises.length) {
        Promise.allSettled(promises).then((res) => {
          const pricesMap: Record<string, number> = {}
          res
            .filter((r) => r.status === "fulfilled")
            .forEach((p) => {
              if (p.value?.id) {
                pricesMap[p.value.id] = p.value.amount ?? 0
              }
            })

          setCalculatedPricesMap(pricesMap)
          setIsLoadingPrices(false)
        })
      }
    }
  }, [availableShippingMethods])

  // az atveteli lista nyitva, ha a (megerositett) mod atvetel; a mod a bongeszo munkamenetbol erkezik, ezert kulon figyeljuk
  useEffect(() => {
    if (_pickupMethods?.find((m) => m.id === shippingMethodId)) {
      setShowPickupOptions(PICKUP_OPTION_ON)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableShippingMethods, shippingMethodId])

  // UTANA ALL az atveteli lista effektje utan: ugyanabban a kommitban az meg a regi modot latja, es visszakapcsolna a listat.
  // a tartalom valtozott a lepes nyitva tartasa alatt (masik lap): a korabbi kijeloles sem all meg, kulonben ugyanarra a radiora ujra kattintani nem lehetne
  const elozoUjjlenyomat = useRef(tetelUjjlenyomat)
  useEffect(() => {
    if (elozoUjjlenyomat.current === tetelUjjlenyomat) return
    elozoUjjlenyomat.current = tetelUjjlenyomat
    setShippingMethodId(null)
    setUjraKell(!!kosarModOpcio)
    setShowPickupOptions(PICKUP_OPTION_OFF)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tetelUjjlenyomat])

  const handleEdit = () => {
    router.push(pathname + "?step=delivery", { scroll: false })
  }

  // A futarnak szolo megjegyzes csak hazhoz szallitasnal el (kartya d3b54954).
  const hazhoz =
    !!shippingMethodId &&
    !pontModok.has(shippingMethodId) &&
    !_pickupMethods?.some((m) => m.id === shippingMethodId)

  /*
    A FUTARNAK TELEFONSZAM KELL (kartya 125456f5): a cim lepesen nem kotelezo, mert ott meg nem tudjuk a modot. Futaros vagy csomagpontos mod mellett, ha a kosarban
    nincs hasznalhato szam, itt kerjuk be, es a "Tovabb" menti a szallitasi cimre.
  */
  const futaros =
    !!shippingMethodId &&
    !_pickupMethods?.some((m) => m.id === shippingMethodId)
  const telefonKell = futaros && !hasznalhatoTelefon(kosarTelefonja(cart))
  const [ujTelefon, setUjTelefon] = useState(() => kosarTelefonja(cart))

  const handleSubmit = async () => {
    if (telefonKell) {
      setIsLoading(true)
      const mentes = await mentsSzallitasiTelefont(cart.id, ujTelefon)
      setIsLoading(false)
      if (!mentes.ok) {
        setError(mentes.kod ? t(mentes.kod) : mentes.uzenet)
        return
      }
    }
    const valtozas = megjegyzesValtozas(
      megjegyzesekKosarbol(cart.metadata),
      megjegyzesek,
      hazhoz,
    )
    if (valtozas) {
      setIsLoading(true)
      const eredmeny = await mentsMegjegyzeseket(cart.id, valtozas)
      setIsLoading(false)
      if (!eredmeny.ok) {
        setError(eredmeny.kod ? t(eredmeny.kod) : eredmeny.uzenet)
        return
      }
    }
    router.push(pathname + "?step=payment", { scroll: false })
  }

  /** A vevo kivalasztotta ezt a modot: a bongeszo munkamenetben megerositjuk (a kosarhoz kotve). */
  const megerosit = (opcioId: string) => {
    try {
      mentMegerositest(
        bongeszoTarolo(),
        cart.id,
        opcioId,
        kosarTetelUjjlenyomat(cart.items),
      )
    } catch {
      // nincs tarolo: a vevo a kovetkezo lepesnel ujra valaszt
    }
  }

  /**
   * A kosarban allo, HASZNALHATO csomagpont ehhez a modhoz, vagy `undefined`. A csak csomagboltba mehető kosárnál (`csakCsomagbolt`) a korábban választott GLS automata nem pont (barracuda 84299):
   * a háttér a módot csak a beállításkor és a rendelés lezárásakor nézi, a kártyás zárolás közben nem, tehát itt kell kiszűrni.
   */
  const kosarbanAlloPont = (opcioId: string, pontMod: PontMod) => {
    const kosarban = cart.shipping_methods?.at(-1)
    if (kosarban?.shipping_option_id !== opcioId) return undefined
    const pont = (kosarban.data as Record<string, unknown> | undefined)?.[
      pontMod.adatKulcs
    ] as FoxpostKivalasztott | undefined
    if (
      pont &&
      csakCsomagbolt &&
      pontMod.adatKulcs === "gls_pickup_point" &&
      (pont as GlsKivalasztott).type !== "parcel-shop"
    )
      return undefined
    return pont
  }

  const handleSetShippingMethod = async (
    id: string,
    variant: "shipping" | "pickup",
  ) => {
    setError(null)

    if (variant === "pickup") {
      setShowPickupOptions(PICKUP_OPTION_ON)
    } else {
      setShowPickupOptions(PICKUP_OPTION_OFF)
    }

    // CSOMAGPONTOS MOD (Foxpost, GLS): csak ponttal allithato be. A valaszto
    // nyilik meg, es a pont kivalasztasa allitja be a modot (`handlePont`).
    const pontMod = pontModok.get(id)
    if (pontMod) {
      setShippingMethodId(id)
      /*
        HA A KOSARBAN MAR EZ A MOD ALL A PONTJAVAL, A KATTINTAS A VEVO VALASZTASA (hibakereses, acrobot 84199): a valaszto a pontot "Kivalasztva" mutatja, a "Tovabb" mehet, tehat a
        megerositest is menteni kell. Kulonben a fizetesi oldal vedoje visszadobott, es ugyanaz a kattintas ujra ugyanoda vitt (hurok). Pont nelkul elobb pontot kell valasztani.
      */
      if (kosarbanAlloPont(id, pontMod)) megerosit(id)
      return
    }

    let currentId: string | null = null
    setIsLoading(true)
    setShippingMethodId((prev) => {
      currentId = prev
      return id
    })

    /*
      A HIBA A MUVELET VALASZABOL JON, NEM A KIVETELBOL.

      Itt korabban `.catch((err) => setError(err.message))` allt. Produkcioban
      a Next a szerver-muveletbol DOBOTT hiba uzenetet lecsereli egy altalanos
      angol mondatra, tehat a vevo a penztarban is azt latta volna, amit a
      kedvezmenykodnal mar lemertunk (#371). Egy VISSZAADOTT ertek
      valtozatlanul atmegy a hataron.

      A VISSZAALLITAS IS AZ AGHOZ TARTOZIK: sikertelen beallitasnal a
      valasztott mod visszaugrik az elozore, kulonben a felulet olyat mutatna
      kivalasztottnak, ami nem all a kosarban.
    */
    try {
      const eredmeny = await setShippingMethod({
        cartId: cart.id,
        shippingMethodId: id,
      })

      if (!eredmeny.ok) {
        setShippingMethodId(currentId)
        setError(eredmeny.kod ? t(eredmeny.kod) : eredmeny.uzenet)
      } else {
        megerosit(id)
        await kuponUjraAlkalmaz()
      }
    } catch {
      setShippingMethodId(currentId)
      setError(t("checkoutShipping.errorFailed"))
    } finally {
      setIsLoading(false)
    }
  }

  /**
   * A MEGJEGYZETT KUPONKÓD ÚJRAALKALMAZÁSA a szállítási mód beállítása UTÁN (card 2cc0fb18, 4/4). A Medusa a nem alkalmazható
   * szállítási kupont a mód váltásakor csendben leveszi, és a váltás a leesett kódot nem hozza vissza (mérve a teszt boltban).
   * A SZERVER VÁLASZA A MÉRTÉK: ha egy megjegyzett kód a kosáron maradt, nincs mit mondani; ha nem, egy mondatban megmondjuk,
   * hogy erre a módra nem érvényes. Nincs ciklus: egy módváltás egy újrapróbálás, és a kód a megjegyzésben marad, ha a vevő
   * visszavált a módra, amire szól.
   */
  const kuponUjraAlkalmaz = async () => {
    setKuponUzenet(null)
    let megjegyzett: string[] = []
    try {
      megjegyzett = emlekezettKodok(window.sessionStorage, cart.id)
    } catch {
      return
    }
    if (megjegyzett.length === 0) return
    const kosaron = (cart.promotions ?? [])
      .map((p) => p.code)
      .filter((c): c is string => typeof c === "string")
    const kodok = ujraAlkalmazandoKodok(kosaron, megjegyzett)
    const eredmeny = await applyPromotions(kodok)
    // a re-apply that did not happen is said out loud: without it the discount is missing from the total with no word
    if (!eredmeny.ok) {
      setKuponUzenet(t(eredmeny.kod))
      return
    }
    if (!eredmeny.elfogadva) return
    if (elesettKodok(megjegyzett, eredmeny.elfogadva).length > 0)
      setKuponUzenet(t("checkoutShipping.couponNotForMethod"))
  }

  /*
    A KOSAR LAPON ELOVALASZTOTT MOD (A v2, acrobot 73256 "(A)"): ha a kosarban meg nincs szallitasi mod, es a vevo a kosar lapon kivalasztott egyet (`szallitas-eloval`, a bongeszo munkamenetben, ehhez a kosarhoz kotve), a lepes
    megnyilasakor ez a mod lep ELORE, UGYANAZZAL a kezelovel, mintha ra kattintott volna (csomagpontos modnal a valaszto nyilik, a pont kivalasztasa allit be); a vevo itt megerositi. Az elovalasztast EGYSZER hasznaljuk fel. Ami mar
    nincs a kinalatban, azt eldobjuk. Kapcsolo nelkul nincs elovalasztas (a kosar nem ir), tehat itt semmi nem tortenik.
  */
  useEffect(() => {
    if (!isOpen || shippingMethodId) return
    let id: string | null = null
    try {
      // a MEGEROSITETT mod mellett a kosar lap elovalasztasa nem ir felul semmit; a megerositetlen modot a vevo kosar lapi, kifejezett valasztasa felulirja
      const tetelek = kosarTetelUjjlenyomat(cart.items)
      if (megerositettMod(bongeszoTarolo(), cart.id, kosarModOpcio, tetelek))
        return
      id = olvasElovalasztast(window.sessionStorage, cart.id, tetelek)
    } catch {
      return
    }
    if (!id) return
    // a kinalat meg nem erkezett meg: az elovalasztast NEM dobjuk el (barracuda 73287), a lepes ujra nyilasakor probalkozunk
    if (!availableShippingMethods) return
    try {
      torolElovalasztast(window.sessionStorage)
    } catch {
      // nincs tarolo
    }
    const opcio = availableShippingMethods.find((m) => m.id === id)
    if (!opcio) return
    void handleSetShippingMethod(
      id,
      _pickupMethods?.some((m) => m.id === id) ? "pickup" : "shipping",
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, availableShippingMethods])

  const aktivPontMod = shippingMethodId
    ? pontModok.get(shippingMethodId)
    : undefined

  const handlePont = async (
    pont: { id: string; zip?: string },
    forras?: "finder" | "fallback",
  ) => {
    if (!shippingMethodId || !aktivPontMod) return
    setError(null)
    setIsLoading(true)
    try {
      const eredmeny = await setShippingMethod({
        cartId: cart.id,
        shippingMethodId,
        data:
          aktivPontMod.adatKulcs === "gls_pickup_point"
            ? glsSzallitasiAdat(pont.id, forras ?? "fallback")
            : aktivPontMod.adatKulcs === "mpl_pickup_point"
              ? mplSzallitasiAdat(pont.id, pont.zip)
              : foxpostSzallitasiAdat(pont.id, forras ?? "fallback"),
      })
      if (!eredmeny.ok)
        setError(eredmeny.kod ? t(eredmeny.kod) : eredmeny.uzenet)
      else {
        megerosit(shippingMethodId)
        await kuponUjraAlkalmaz()
      }
    } catch {
      setError(t("checkoutShipping.errorFailed"))
    } finally {
      setIsLoading(false)
    }
  }

  // A kosarban allo mod: a "Tovabb" csak akkor mehet, ha a KIVALASZTOTT mod
  // tenyleg a kosarban all. Foxpostnal a pont kivalasztasaig nem all ott.
  const kosarMod = cart.shipping_methods?.at(-1)
  const kosarPont =
    aktivPontMod && shippingMethodId
      ? kosarbanAlloPont(shippingMethodId, aktivPontMod)
      : undefined
  // A "Tovabb" UGYANAZT kerdezi, amit a fizetesi oldal vedoje (`megerositettMod`): nem lehet aktiv ugy, hogy a vedo visszadob.
  const megerositve =
    !!shippingMethodId &&
    megerositettMod(
      bongeszoTarolo(),
      cart.id,
      kosarMod?.shipping_option_id,
      tetelUjjlenyomat,
    ) === shippingMethodId
  // Egy atveteli hely eseten a kosarban allo atvetel adatai (a lezart lepes osszegzesehez): az opcio a kinalatbol jon,
  // mert a kosar modja csak a nevet hordozza, a bolt cimet nem.
  const egyAtvetelAdatai =
    _pickupMethods?.length === 1 &&
    kosarMod?.shipping_option_id === _pickupMethods[0].id
      ? {
          cim: formatAddress(
            (
              _pickupMethods[0] as unknown as {
                service_zone?: {
                  fulfillment_set?: {
                    location?: { address: HttpTypes.StoreCartAddress }
                  }
                }
              }
            ).service_zone?.fulfillment_set?.location?.address,
            locale,
          ),
        }
      : null
  const foxpostAktiv = !!foxpostOptionId && shippingMethodId === foxpostOptionId
  const glsPontAktiv = glsOptions.find((o) => o.option_id === shippingMethodId)
  const mplPontAktiv = mplOptions.find((o) => o.option_id === shippingMethodId)

  /**
   * A SOR SZOVEGE ES LOGOJA SZOLGALTATONKENT (a GLS-prompt 2. pontja, Figma
   * 508:34-508:70): a mod neve az adatbazisban marad, a vevo ezt latja.
   */
  const sorOf = (optionId: string) => {
    if (optionId === foxpostOptionId)
      return {
        ...szallitasiSor("foxpost", t, rendelesre),
        logo: "foxpost" as const,
      }
    const pont = glsOptions.find((o) => o.option_id === optionId)
    if (pont)
      return {
        ...szallitasiSor(
          pont.heavy ? "glsPontNehez" : "glsPont",
          t,
          rendelesre,
        ),
        logo: GLS_LOGO.csomagpont,
      }
    const haz = glsHomeOptions.find((o) => o.option_id === optionId)
    if (haz)
      return {
        ...szallitasiSor(haz.heavy ? "glsHazNehez" : "glsHaz", t, rendelesre),
        logo: GLS_LOGO.altalanos,
      }
    // MPL (0588e52b): a nev es a leiras a szotarbol; hivatalos MPL-logo meg nincs a kirakatban, tehat nincs logo
    const mplPont = mplOptions.find((o) => o.option_id === optionId)
    if (mplPont)
      return {
        ...szallitasiSor(
          mplPont.kind === "locker" ? "mplAutomata" : "mplPostapont",
          t,
          rendelesre,
        ),
        logo: null,
      }
    if (mplHomeOptions.some((o) => o.option_id === optionId))
      return { ...szallitasiSor("mplHaz", t, rendelesre), logo: null }
    return null
  }

  useEffect(() => {
    setError(null)
  }, [isOpen])

  // a bolti atvetel soran is (acrobot 79344): a vevo ne jojjon be, amig az aru nincs meg
  const atvetelErkezesre =
    rendelesre && !atvetelLetiltva
      ? ` · ${t("checkoutShipping.modePickupWaiting")}`
      : null

  const lezart = !isOpen && (cart.shipping_methods?.length ?? 0) === 0
  const arSzovegIde = (amount: number) =>
    arSzoveg(amount, cart?.currency_code, t)
  const tiltott = !!foxpostTiltottTetel

  return (
    <section
      className={
        a2
          ? `${KARTYA} p-4 small:p-6`
          : "border border-acr-line bg-acr-white px-4 py-5 small:px-6 small:py-6"
      }
    >
      <div className="mb-4 flex flex-row items-center justify-between">
        <h2
          {...lepesCim("delivery")}
          className={clx(
            a2
              ? "flex flex-row items-center gap-x-2 font-text text-h2 text-tk-ink"
              : "flex flex-row items-center gap-x-2 text-[22px] font-normal leading-[28px] text-acr-ink small:text-[26px] small:leading-[32px]",
            { "pointer-events-none select-none opacity-50": lezart },
          )}
        >
          {t("checkoutShipping.heading")}
          {!isOpen && (cart.shipping_methods?.length ?? 0) > 0 && (
            <CheckCircleSolid />
          )}
        </h2>
        {!isOpen &&
          cart?.shipping_address &&
          cart?.billing_address &&
          cart?.email && (
            <button
              onClick={handleEdit}
              className={
                a2
                  ? `${LINK} inline-flex min-h-[var(--touch)] items-center font-text text-body`
                  : "inline-flex min-h-[var(--touch)] items-center text-[14px] font-medium leading-[22px] text-acr-ocean underline"
              }
              data-testid="edit-delivery-button"
            >
              {t("checkoutPage.edit")}
            </button>
          )}
      </div>
      {isOpen ? (
        <>
          <div className="grid">
            <div className="flex flex-col">
              <span className="text-[16px] font-medium leading-[26px] text-acr-ink">
                {t("checkoutShipping.modeHeading")}
              </span>
              <span className="mb-4 text-[14px] leading-[22px] text-acr-slate">
                {t("checkoutShipping.modeLead")}
              </span>
            </div>
            <div data-testid="delivery-options-container">
              <div className="pb-8 pt-2 small:pt-0">
                {hasPickupOptions && (
                  <RadioGroup
                    value={showPickupOptions}
                    onChange={(_value) => {
                      const id = _pickupMethods.find(
                        (option) => !option.insufficient_inventory,
                      )?.id

                      if (id) {
                        handleSetShippingMethod(id, "pickup")
                      }
                    }}
                  >
                    <Radio
                      value={PICKUP_OPTION_ON}
                      disabled={atvetelLetiltva}
                      data-testid="delivery-option-radio"
                      className={clx(
                        modKartya(a2, showPickupOptions === PICKUP_OPTION_ON),
                        { "cursor-not-allowed opacity-60": atvetelLetiltva },
                      )}
                    >
                      <div className="flex items-center gap-x-4">
                        <PenztarRadioJelolo
                          kijelolt={showPickupOptions === PICKUP_OPTION_ON}
                        />
                        {a2 ? (
                          // A v2: a boltnak is van alcime, mint a tobbi sornak (Picasso 73067): a bolt cime es a nyitott napok, a lablec forrasabol
                          <span className="flex flex-col">
                            <span className="text-[14px] leading-[22px] text-acr-ink">
                              {t("checkoutShipping.storePickup")}
                            </span>
                            <span
                              className="font-text text-small text-tk-muted"
                              data-testid="bolti-atvetel-alcim"
                            >
                              {boltiAtvetelAlcim(locale)}
                              {atvetelErkezesre}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[14px] leading-[22px] text-acr-ink">
                            {t("checkoutShipping.storePickup")}
                            {atvetelErkezesre}
                          </span>
                        )}
                      </div>
                      <span className="justify-self-end text-[14px] leading-[22px] text-acr-ink">
                        {raktarAr === null ? "" : arSzovegIde(raktarAr)}
                      </span>
                    </Radio>
                    {atvetelLetiltva && (
                      <span
                        className="mb-2 block text-[13px] leading-[18px] text-acr-ink"
                        data-testid="bolti-atvetel-tiltva"
                      >
                        {boltiAtvetelTiltvaSzoveg(boltiHiany, t)}
                      </span>
                    )}
                  </RadioGroup>
                )}
                <RadioGroup
                  value={shippingMethodId}
                  onChange={(v) => {
                    if (v) {
                      return handleSetShippingMethod(v, "shipping")
                    }
                  }}
                >
                  {_shippingMethods
                    ?.filter(
                      (option) => !(tiltott && option.id === foxpostOptionId),
                    )
                    .map((option) => {
                      const isDisabled =
                        option.price_type === "calculated" &&
                        !isLoadingPrices &&
                        typeof calculatedPricesMap[option.id] !== "number"
                      const sor = sorOf(option.id)

                      return (
                        <Radio
                          key={option.id}
                          value={option.id}
                          data-testid="delivery-option-radio"
                          disabled={isDisabled}
                          className={clx(
                            modKartya(a2, option.id === shippingMethodId),
                            { "cursor-not-allowed opacity-60": isDisabled },
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-x-4">
                            <PenztarRadioJelolo
                              kijelolt={option.id === shippingMethodId}
                            />
                            {sor ? (
                              // A szolgaltato sajat megnevezese es logoja (a
                              // GLS-prompt 2. pontja); a mod neve az
                              // adatbazisban marad, ahogy van.
                              <span className="flex min-w-0 flex-col">
                                <span
                                  className="text-[14px] leading-[22px] text-acr-ink"
                                  data-testid={
                                    option.id === foxpostOptionId
                                      ? "foxpost-mod-nev"
                                      : "szallitasi-sor-nev"
                                  }
                                >
                                  {sor.nev}
                                </span>
                                <span
                                  className={
                                    a2
                                      ? "font-text text-small text-tk-muted"
                                      : "text-[12px] leading-[18px] text-acr-slate"
                                  }
                                  data-testid="szallitasi-sor-leiras"
                                >
                                  {sor.leiras}
                                </span>
                              </span>
                            ) : (
                              <span className="text-[14px] leading-[22px] text-acr-ink">
                                {option.name}
                              </span>
                            )}
                          </div>
                          {sor?.logo === "foxpost" ? (
                            <FoxpostLogo className="ml-auto mr-6 hidden h-[30px] w-auto shrink-0 small:block" />
                          ) : sor?.logo ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={sor.logo}
                              alt=""
                              className={clx(
                                "ml-auto mr-4 hidden w-auto shrink-0 small:block",
                                sor.logo === GLS_LOGO.altalanos
                                  ? "h-[22px]"
                                  : "h-[28px]",
                              )}
                              data-testid="szallitasi-sor-logo"
                            />
                          ) : null}
                          <span className="justify-self-end text-[14px] leading-[22px] text-acr-ink">
                            {option.price_type === "flat" ? (
                              arSzovegIde(option.amount!)
                            ) : typeof calculatedPricesMap[option.id] ===
                              "number" ? (
                              // a NULLA is ar ("Ingyenes", a kosar a kuszob folott): a `? :` a nullat hamisnak olvasta, es kotojelet irt (QA, 2026-12-10)
                              arSzovegIde(calculatedPricesMap[option.id]!)
                            ) : isLoadingPrices ? (
                              <Loader />
                            ) : (
                              "-"
                            )}
                          </span>
                        </Radio>
                      )
                    })}
                </RadioGroup>
                {foxpostTiltottTetel ? (
                  // a FOXPOST nem csak eltunik: a kartyaja ott all halvanyan, nem
                  // valaszthatoan, es az ok a SAJAT kartyajaban olvashato (Figma
                  // 486:346; acrobot, 2026-11-02)
                  <div
                    aria-disabled="true"
                    className="mb-2 flex cursor-not-allowed items-start justify-between gap-3 border border-acr-line px-4 py-4 opacity-60 small:px-6"
                    data-testid="foxpost-kartya-tiltva"
                  >
                    <div className="flex min-w-0 items-start gap-x-4">
                      <PenztarRadioJelolo kijelolt={false} />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-[14px] leading-[22px] text-acr-ink">
                          {szallitasiSor("foxpost", t).nev}
                        </span>
                        <span
                          className={
                            a2
                              ? "font-text text-small text-tk-muted"
                              : "text-[12px] leading-[18px] text-acr-slate"
                          }
                        >
                          {szallitasiSor("foxpost", t, rendelesre).leiras}
                        </span>
                        <span
                          className="mt-1 text-[13px] leading-[18px] text-acr-ink"
                          data-testid="foxpost-tiltva"
                        >
                          {foxpostTiltvaSzoveg(foxpostTiltottTetel, t)}
                        </span>
                      </span>
                    </div>
                    <FoxpostLogo className="ml-auto hidden h-[30px] w-auto shrink-0 small:block" />
                  </div>
                ) : null}
                {foxpostAktiv ? (
                  <FoxpostValaszto
                    key={shippingMethodId ?? ""}
                    kivalasztott={kosarPont ?? null}
                    onValaszt={(pont, forras) => handlePont(pont, forras)}
                  />
                ) : glsPontAktiv ? (
                  <GlsValaszto
                    key={shippingMethodId ?? ""}
                    optionId={glsPontAktiv.option_id}
                    nehez={glsPontAktiv.heavy}
                    automataNem={csakCsomagbolt}
                    cartId={cart?.id ?? null}
                    kivalasztott={(kosarPont as GlsKivalasztott) ?? null}
                    onValaszt={(id, forras) => handlePont({ id }, forras)}
                  />
                ) : mplPontAktiv && aktivPontMod ? (
                  <div
                    className="flex flex-col gap-2"
                    data-testid="mpl-valaszto"
                  >
                    <p className="text-[15px] font-medium text-acr-ink">
                      {t("checkoutShipping.mplListHeading")}
                    </p>
                    <CsomagpontValaszto
                      key={shippingMethodId ?? ""}
                      szolgaltato="MPL"
                      kereso={aktivPontMod.kereso}
                      kivalasztott={kosarPont ?? null}
                      onValaszt={handlePont}
                      szovegek={{
                        ...listaSzovegek(t, "MPL"),
                        hiba: t("checkoutShipping.mplListFailed"),
                      }}
                      keresoCimke={t("checkoutShipping.mplSearchLabel")}
                    />
                  </div>
                ) : aktivPontMod ? (
                  <CsomagpontValaszto
                    key={shippingMethodId ?? ""}
                    szolgaltato={aktivPontMod.szolgaltato}
                    kereso={aktivPontMod.kereso}
                    kivalasztott={kosarPont ?? null}
                    onValaszt={handlePont}
                  />
                ) : null}
              </div>
            </div>
          </div>

          {showPickupOptions === PICKUP_OPTION_ON && (
            <div className="grid">
              <div className="flex flex-col">
                <span className="text-[16px] font-medium leading-[26px] text-acr-ink">
                  {t("checkoutShipping.storeHeading")}
                </span>
                <span className="mb-4 text-[14px] leading-[22px] text-acr-slate">
                  {t("checkoutShipping.storeLead")}
                </span>
              </div>
              <div data-testid="delivery-options-container">
                <div className="pb-8 pt-2 small:pt-0">
                  <RadioGroup
                    value={shippingMethodId}
                    onChange={(v) => {
                      if (v) {
                        return handleSetShippingMethod(v, "pickup")
                      }
                    }}
                  >
                    {_pickupMethods?.map((option) => {
                      return (
                        <Radio
                          key={option.id}
                          value={option.id}
                          disabled={option.insufficient_inventory}
                          data-testid="delivery-option-radio"
                          className={clx(
                            modKartya(a2, option.id === shippingMethodId),
                            {
                              "cursor-not-allowed opacity-60":
                                option.insufficient_inventory,
                            },
                          )}
                        >
                          <div className="flex items-start gap-x-4">
                            <PenztarRadioJelolo
                              kijelolt={option.id === shippingMethodId}
                            />
                            <div className="flex flex-col">
                              <span
                                className="text-[14px] leading-[22px] text-acr-ink"
                                data-testid="uzlet-kartya-nev"
                              >
                                {/*
                                  EGY ATVETELI HELYNEL A KARTYA CIME AZ UZLET NEVE, nem az opcio neve: az opcio neve ("Bolti átvétel") ugyanaz
                                  a szo, mint a mod-kartya felirata ("Átvétel üzletben"), es egy uzlet mellett ketszer olvasodott egymas alatt.
                                  Tobb atveteli helynel az opcio neve marad (az mondja meg, melyik uzlet). A nev ugyanaz a szotar-kulcs, mint a
                                  visszaigazolon (`orderConfirmed.shopName`).
                                */}
                                {_pickupMethods?.length === 1
                                  ? t("orderConfirmed.shopName")
                                  : option.name}
                              </span>
                              <span
                                className={
                                  a2
                                    ? "font-text text-small text-tk-muted"
                                    : "text-[12px] leading-[18px] text-acr-slate"
                                }
                              >
                                {formatAddress(
                                  (
                                    option as unknown as {
                                      service_zone?: {
                                        fulfillment_set?: {
                                          location?: {
                                            address: HttpTypes.StoreCartAddress
                                          }
                                        }
                                      }
                                    }
                                  ).service_zone?.fulfillment_set?.location
                                    ?.address,
                                  locale,
                                )}
                              </span>
                              {option.insufficient_inventory && (
                                <span
                                  className="mt-1 text-[13px] leading-[18px] text-acr-ink"
                                  data-testid="bolti-atvetel-lista-tiltva"
                                >
                                  {boltiAtvetelTiltvaSzoveg(boltiHiany, t)}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="justify-self-end text-[14px] leading-[22px] text-acr-ink">
                            {arSzovegIde(option.amount!)}
                          </span>
                        </Radio>
                      )
                    })}
                  </RadioGroup>
                </div>
              </div>
            </div>
          )}

          <RendelesMegjegyzes
            ertek={megjegyzesek}
            valtozik={setMegjegyzesek}
            hazhoz={hazhoz}
          />

          <div>
            <ErrorMessage
              error={error}
              data-testid="delivery-option-error-message"
            />
            {kuponUzenet && (
              <p
                className="pt-2 text-[13px] leading-5 text-acr-slate"
                data-testid="shipping-coupon-note"
              >
                {kuponUzenet}
              </p>
            )}
            {telefonKell ? (
              <div className="max-w-md pt-4" data-testid="telefon-bekeres">
                <PenztarMezo
                  label={t("checkoutPage.phone")}
                  name="shipping_phone"
                  type="tel"
                  autoComplete="tel"
                  value={ujTelefon}
                  onChange={(e) => setUjTelefon(e.target.value)}
                  required
                  aria-describedby="telefon-magyarazat"
                  data-testid="delivery-phone-input"
                />
                <p
                  id="telefon-magyarazat"
                  className="pt-1 text-[13px] leading-5 text-acr-slate"
                >
                  {t(
                    ujTelefon.trim() && !hasznalhatoTelefon(ujTelefon)
                      ? "checkoutShipping.phoneInvalid"
                      : "checkoutShipping.phoneHint",
                  )}
                </p>
              </div>
            ) : null}
            {!shippingMethodId ? (
              <p
                className="pt-2 text-[13px] leading-5 text-acr-slate"
                role="status"
                data-testid="shipping-valassz-uzenet"
              >
                {t(
                  ujraKell
                    ? "checkoutShipping.chooseAgain"
                    : "checkoutShipping.chooseFirst",
                )}
              </p>
            ) : aktivPontMod && !kosarPont ? (
              <p
                className="pt-2 text-[13px] leading-5 text-acr-slate"
                role="status"
                data-testid="shipping-valassz-pont-uzenet"
              >
                {t("checkoutShipping.choosePointFirst")}
              </p>
            ) : !isLoading &&
              kosarMod?.shipping_option_id === shippingMethodId &&
              !megerositve ? (
              <p
                className="pt-2 text-[13px] leading-5 text-acr-slate"
                role="status"
                data-testid="shipping-valassz-uzenet"
              >
                {t("checkoutShipping.chooseFirst")}
              </p>
            ) : telefonKell && !hasznalhatoTelefon(ujTelefon) ? (
              <p
                className="pt-2 text-[13px] leading-5 text-acr-slate"
                role="status"
                data-testid="shipping-telefon-uzenet"
              >
                {t("checkoutShipping.phoneFirst")}
              </p>
            ) : null}
            <PenztarGomb
              type="button"
              className="mt-2"
              onClick={handleSubmit}
              loading={isLoading}
              disabled={
                !megerositve ||
                (!!aktivPontMod && !kosarPont) ||
                (telefonKell && !hasznalhatoTelefon(ujTelefon))
              }
              data-testid="submit-delivery-option-button"
            >
              {t("checkoutShipping.toPayment")}
            </PenztarGomb>
          </div>
        </>
      ) : (
        <div>
          {cart &&
            !!shippingMethodId &&
            (cart.shipping_methods?.length ?? 0) > 0 && (
              <div className="flex flex-col">
                <p
                  className={
                    a2
                      ? "mb-1 font-text text-label text-tk-muted"
                      : "mb-1 text-[12px] font-medium uppercase leading-[16px] tracking-[1.8px] text-acr-slate"
                  }
                >
                  {t("checkoutShipping.summaryMode")}
                </p>
                <p
                  className="text-[14px] leading-[22px] text-acr-ink"
                  data-testid="delivery-summary-mode"
                >
                  {/*
                  A LEZART LEPES UGYANAZT MONDJA, MINT A KARTYA: egy atveteli helynel az uzlet neve (`orderConfirmed.shopName`) es a
                  cime all, nem az opcio neve. Tobb helynel az opcio neve marad (az mondja meg, melyik uzlet).
                */}
                  {egyAtvetelAdatai
                    ? t("orderConfirmed.shopName")
                    : kosarMod?.name}{" "}
                  {arSzovegIde(cart.shipping_methods!.at(-1)!.amount!)}
                </p>
                {egyAtvetelAdatai?.cim ? (
                  <p
                    className="break-words text-[14px] leading-[22px] text-acr-ink"
                    data-testid="delivery-summary-address"
                  >
                    {egyAtvetelAdatai.cim}
                  </p>
                ) : null}
                {kosarPont?.name ? (
                  // a valasztott pont a lezart lepesben is latszik (Foxpost-prompt 4. pont)
                  <p
                    className="break-words text-[14px] leading-[22px] text-acr-ink"
                    data-testid="delivery-summary-point"
                  >
                    {kosarPont.name}
                  </p>
                ) : null}
              </div>
            )}
        </div>
      )}
    </section>
  )
}

export default Shipping
