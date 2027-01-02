import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import { retrieveCart, retrieveCartShippingClass } from "@lib/data/cart"
import { sajatKosarLeadva } from "@lib/data/leadott-kosar"
import LeadottKosar from "@modules/checkout/components/leadott-kosar"
import { retrieveCustomer } from "@lib/data/customer"
import { pontAllapot, pontVendegnek } from "@lib/data/husegpont"
import { kosarFoglalasai } from "@lib/data/kosar-foglalas"
import {
  retrieveFoxpostOption,
  retrieveGlsModok,
  retrieveMplModok,
} from "@lib/data/csomagpont"
import { listCartShippingMethods } from "@lib/data/fulfillment"
import { kosarSzallitasiSorok } from "@lib/data/product-shipping"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { ELKELT_PARAM, elkeltKezelok } from "@lib/util/elkelt-darab"
import {
  getPenztarUzenet,
  getPenztarUzenetNev,
  NINCS_KOSAR,
} from "@lib/data/cookies"
import PenztarUzenet from "@modules/checkout/components/penztar-uzenet"
import CartTemplate from "@modules/cart/templates"
import { MerokodPenztarIndulas } from "@modules/suti/merokod-kibocsatok"
import { kosarEsemeny } from "@lib/util/merokod-tetelek"
import { Metadata } from "next"
import { notFound } from "next/navigation"

/**
 * A kosar oldal a kereso-parametert is olvassa (`elkelt`, V2.5), ezert kifejezetten dinamikus: a kosar amugy is sutibol dolgozik, de
 * az `isr-lapok.spec` minden `searchParams`-olvaso laptol kimondva kéri (`DYNAMIC_SERVER_USAGE` 500 ellen).
 */
export const dynamic = "force-dynamic"

export async function generateMetadata(props: {
  params: Promise<{ countryCode: string }>
}): Promise<Metadata> {
  const { countryCode } = await props.params
  const t = await vevoiForditas(localeOf(countryCode))
  return {
    title: t("cartPage.title"),
    description: t("cartPage.metaDescription"),
    // NEM INDEXELHETO (S12, nautilus audit 2026-12-16): a robots.txt NEM tiltja (a noindexet a Google csak letoltve latja), tehat a laponkenti meta robots az egyetlen jel
    robots: { index: false, follow: false },
  }
}

export default async function Cart(props: {
  params: Promise<{ countryCode: string }>
  searchParams?: Promise<{ elkelt?: string | string[] }>
}) {
  const { countryCode } = await props.params
  const elkelt = elkeltKezelok((await props.searchParams)?.[ELKELT_PARAM])

  const cart = await retrieveCart(undefined, undefined, { now: true }).catch(
    (error) => {
      console.error(error)
      return notFound()
    },
  )

  // a cart that is already an order is not shown as a cart: it goes on to the confirmation (card d7578262)
  if (cart && (await sajatKosarLeadva())) return <LeadottKosar />

  const customer = await retrieveCustomer()
  /**
   * A SZALLITASI OSZTALY A HATTEROLDALROL, nem a kosar tartalmabol
   * kikovetkeztetve: az `shipping_class_source` megmondja, MELYIK sor idezte
   * elo, es a megnevezes az egesz sav indoka.
   */
  const shippingClass = await retrieveCartShippingClass()
  /** V2.3 S2b: a kosar egyedi darabjainak sajat foglalasa (a hiba itt sem allitja meg a lapot) */
  const foglalasok = cart?.items?.length
    ? await kosarFoglalasai(
        cart.items.flatMap((tetel) =>
          tetel.variant_id ? [tetel.variant_id] : [],
        ),
      ).catch(() => null)
    : null

  /** Az ÁTVÉTEL doboz (tájékoztató): a bolt szállítási opciói a kosárhoz; a hiba itt sem állítja meg a lapot (`null`: nincs doboz). */
  const szallitasiOpciok =
    cart?.id && cart.items?.length
      ? await listCartShippingMethods(cart.id)
      : null

  /**
   * A MOD NEVE A SZOTARBOL (a kirakat angol nezete, 2026-11-19): a pénztár a Foxpost és a GLS módokat az opció-azonosítójuk szerint ismeri fel, és a
   * nevüket a lap nyelvén a szótárból veszi; a kosár doboza ugyanazt az osztályozást kapja. Nincs opció, nincs lekérdezés; a hiba itt sem állítja meg a lapot.
   */
  const szallitasiOsztaly = szallitasiOpciok?.length
    ? await Promise.all([
        retrieveFoxpostOption(),
        retrieveGlsModok(),
        retrieveMplModok(),
      ])
        .then(([foxpost, gls, mpl]) => ({
          foxpostOptionId: foxpost?.option_id ?? null,
          glsPont: gls.pont,
          glsHaz: gls.haz,
          mplPont: mpl.pont,
          mplHaz: mpl.haz,
        }))
        .catch(() => null)
    : null

  /**
   * AZ A V2 KOSAR (a kapcsolo mogott, futasidoben olvasva, mint a tobbi A v2 oldal): az ingyenes szallitas savja a kosar sajat szallitasi osztalyanak
   * dijaibol es hatarabol. Nincs osztaly vagy nincs valasz: nincs sav, a kosar a regi.
   */
  const a2 =
    a2Aktiv(process.env) && cart?.items?.length
      ? {
          szallitas:
            shippingClass && cart.id
              ? await kosarSzallitasiSorok(
                  shippingClass.shipping_class,
                  cart.id,
                )
              : null,
          t: await vevoiForditas(localeOf(countryCode)),
        }
      : undefined

  // a refused placement that sent the buyer back here still says what happened to the card, in a browser without a cart too
  const uzenet = await getPenztarUzenet(cart?.id ?? NINCS_KOSAR)
  const uzenetNev =
    uzenet === "elengedveKeves"
      ? await getPenztarUzenetNev(cart?.id ?? NINCS_KOSAR)
      : null

  // the points: the signed-in customer's own line in the summary, or one sentence for a guest
  const [pontok, vendegnek] = cart?.items?.length
    ? await Promise.all([
        customer ? pontAllapot() : null,
        customer ? false : pontVendegnek(),
      ])
    : [null, false]

  return (
    <>
      {cart?.id ? (
        <MerokodPenztarIndulas
          esemeny={kosarEsemeny(cart.items)}
          kosar={cart.id}
        />
      ) : null}
      {uzenet ? (
        <div className="bg-tk-bg font-text">
          <div className="mx-auto max-w-[1440px] px-4 pt-8 small:px-16 [&>p]:mb-0">
            <PenztarUzenet fajta={uzenet} nev={uzenetNev} />
          </div>
        </div>
      ) : null}
      <CartTemplate
        a2={a2}
        szallitasiOpciok={szallitasiOpciok}
        szallitasiOsztaly={szallitasiOsztaly}
        cart={cart}
        customer={customer}
        shippingClass={shippingClass}
        pontok={pontok}
        pontVendegnek={vendegnek}
        countryCode={countryCode}
        elkeltKezelok={elkelt}
        foglalasok={foglalasok}
      />
    </>
  )
}
