import PickupNotice from "../components/pickup-notice"
import {
  pickupNoticeProps,
  splitNoticeProps,
} from "../components/pickup-notice/pickup-notice"
import SplitNotice from "../components/pickup-notice/split-notice"
import ElkeltErtesites from "../components/elkelt-ertesites"
import FoglalasSorok from "../components/foglalas-sorok"
import AtvetelFizetes from "../components/atvetel-fizetes"
import type {
  SzallitasiOpcioBemenet,
  SzallitasiOsztaly,
} from "../components/atvetel-fizetes/atvetel-sorok"
import type { FoglalasValasz } from "@lib/util/kosar-foglalas"
import { elkeltATetelek } from "@lib/util/elkelt-darab"
import ItemsTemplate from "./items"
import Summary from "./summary"
import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"
import EmptyCartMessage from "../components/empty-cart-message"
import SignInPrompt from "../components/sign-in-prompt"
import { HttpTypes } from "@medusajs/types"
import type { ProductShippingLine } from "@lib/data/product-shipping"
import type { Translate } from "@lib/i18n/dictionary"
import IngyenesSzallitasSav from "../components/ingyenes-szallitas-sav"
import { szallitasValasztoSorok } from "../components/szallitas-valaszto/sorok"
import { localeOf } from "@lib/i18n/locale"
import type { PontAllapot } from "@lib/util/husegpont"

const CartTemplate = ({
  cart,
  customer,
  shippingClass,
  countryCode,
  elkeltKezelok = [],
  foglalasok = null,
  szallitasiOpciok = null,
  szallitasiOsztaly = null,
  pontok = null,
  pontVendegnek = false,
  a2,
}: {
  /** what the shop says about the customer's loyalty points and this cart; null: no row */
  pontok?: PontAllapot | "hiba" | null
  /** a guest is told that the points can be used after signing in */
  pontVendegnek?: boolean
  /**
   * THE A v2 LOOK OF THE CART (behind `ACROPORA_A2_AKTIV`; the page decides): the free-shipping bar over the items. `sorok` are the delivery lines of the cart's
   * shipping class and the goods total the BACKEND computes (`null`: no answer, no bar). Missing: the cart as before.
   */
  a2?: {
    szallitas: {
      sorok: ProductShippingLine[]
      /** the backend's own goods total (fee lines and the pickup order's lines left out); `null`: it could not be computed */
      arukOsszege: number | null
    } | null
    t: Translate
  }
  /** A bolt szállítási opciói a kosárhoz (az ÁTVÉTEL doboz tájékoztatója); `null`: a bolt nem válaszolt, nincs doboz */
  szallitasiOpciok?: readonly SzallitasiOpcioBemenet[] | null
  /** a penztar osztalyozasa (Foxpost, GLS pont es haz): a doboz a mod nevet ebbol a szotarbol veszi; `null`: a bolt neve */
  szallitasiOsztaly?: SzallitasiOsztaly | null
  /** V2.3 S2b: a bolt valasza a kosar darabjainak foglalasarol (`null`: nincs valasz, nincs sor) */
  foglalasok?: FoglalasValasz | null
  cart: HttpTypes.StoreCart | null
  /** V2.5: a kozben elkelt egyedi darabok kezeloi a kereso-parameterbol; csak a kosarban levo tetelek szamitanak */
  elkeltKezelok?: string[]
  customer: HttpTypes.StoreCustomer | null
  /** the first path segment: `hu` (Hungarian) or `en-hu` (English) */
  countryCode: string
  /**
   * A HATTEROLDAL SZALLITASI OSZTALYA ES AZ OKA, a `store/shipping-class`
   * vegpontrol (#86). `null`, ha a vegpont nem valaszolt: olyankor a sav nem
   * jelenik meg, mert nem allitunk korlatozast, amirol nem tudunk.
   *
   * MIERT NEM A KOSAR TARTALMABOL SZAMOLJUK: eddig az `unique_piece` jelolo
   * volt a helyettesito. Az azt mondta meg, hogy egy tetel EGYEDI DARAB, nem
   * azt, hogy ELO ALLAT -- a ketto nagyresztuk fedi egymast, de nem ugyanaz.
   * A hatteroldal a HAROM ELO ALLAT GYOKERKATEGORIABOL szarmaztatja, es a
   * `shipping_class_source` megnevezi a KIVALTO SORT.
   */
  shippingClass?: {
    shipping_class: string
    shipping_class_source: string | null
    /** P4-2: a bolti átvételes rendelésbe kerülő sorok. */
    split_line_ids?: string[]
  } | null
}) => {
  /*
    A SZALLITASI MOD VALASZTOJA (A v2, acrobot 73256 "(A)"): a bolt sajat opcioibol, a bolt hatarabol es a Korall-szovegekkel; ELOVALASZTAS, a kosar nem allit be szallitasi modot. Nincs opcio / nincs valasz: nincs valaszto, az
    "Atvetel" doboz marad. Ha van, az "Atvetel" resz a valasztoba olvad (a Fizetes mondat marad a dobozban).
  */
  // a gift card goes by e-mail (card 125456f5): no free-shipping bar, no delivery box, no shipping choice
  const digitalis = digitalisKosar(cart)
  const valasztoSorok =
    a2 && cart && szallitasiOpciok && !digitalis
      ? szallitasValasztoSorok({
          opciok: szallitasiOpciok,
          osztaly: szallitasiOsztaly,
          ingyenes: a2.szallitas
            ? {
                sorok: a2.szallitas.sorok,
                arukOsszege: a2.szallitas.arukOsszege,
              }
            : null,
          t: a2.t,
          locale: localeOf(countryCode),
          penznem: cart.currency_code,
        })
      : []
  const csakBolti =
    valasztoSorok.length > 0 && valasztoSorok.every((s) => s.bolti)
  return (
    <div
      className="bg-tk-bg font-text text-body text-tk-ink"
      data-testid="cart-page"
    >
      {/* telefonon alul hely a rogzitett vegosszeg-savnak (az ujjnyi tartalom ne csusszon alá) */}
      <div
        className="mx-auto max-w-[1440px] px-4 py-8 pb-28 small:px-16 small:py-[52px] small:pb-[52px]"
        data-testid="cart-container"
      >
        {/*
          A KET OSZLOP A TERVBOL, MERESSEL: a jobb oszlop FIX 452 pixeles sav,
          a bal oszlop nyeli el a kulonbseget, a koz 44 (nautilus geometriai
          kinyerese a kosar tervlapjarol, visszamerve a fajljabol). A 24-es koz
          a mobil makettek kozti koz volt, es egy mobil-makett kozet tettunk az
          asztali racsra. A `856fr 452fr` arany sem allt a tervben: a 856 a bal
          oszlop kovetkezmenye 1440 pixelen. A TORESPONT (`small:`) szandekosan
          valtozatlan: a `line-state` szerif-toresponja ugyanerre hivatkozik.
          A `kosar-tokenek.spec` a racs sorat a forrasbol olvassa.
        */}
        {cart?.items?.length ? (
          <div className="grid grid-cols-1 small:grid-cols-[minmax(0,1fr)_452px] small:gap-x-[44px]">
            <div className="flex flex-col gap-y-4">
              {(() => {
                const elkeltek = elkeltATetelek(elkeltKezelok, cart.items)
                return elkeltek.length > 0 ? (
                  <ElkeltErtesites
                    elkeltek={elkeltek}
                    countryCode={countryCode}
                    maradtMas={(cart.items?.length ?? 0) > elkeltek.length}
                  />
                ) : null
              })()}
              <FoglalasSorok
                tetelek={cart.items}
                foglalasok={foglalasok}
                countryCode={countryCode}
                elkeltKezelok={elkeltKezelok}
              />
              <ItemsTemplate
                cart={cart}
                countryCode={countryCode}
                sav={
                  a2 && !digitalis ? (
                    <IngyenesSzallitasSav
                      sorok={a2.szallitas?.sorok ?? null}
                      arukOsszege={a2.szallitas?.arukOsszege ?? 0}
                      penznem={cart.currency_code}
                      t={a2.t}
                    />
                  ) : undefined
                }
              />
              {/*
                A TAJEKOZTATAS A TETELEK UTAN ALL (acrobot, 2026-11-02): a
                vevo elobb a sajat tetelet latja, telefonon nem kell egy
                kepernyonyit gorgetni hozza. A terv kikotese valtozatlan: a
                magyarazat a KOSARBAN alljon, ne a fizetesi lepesnel -- aki a
                fizetesnel talalkozik vele eloszor, mar dontott.

                A KET SAV SOSEM EGYUTT ALL, ES EZ MERT: a tiszta bolti
                atveteles kosar `PICKUP_ONLY`, a vegyes kosar `NORMAL` osztaly
                es `split_line_ids` (P4-2, a `resolve-cart-shipping-class`
                specje). Ezert nincs is egy dobozba vonva: nem ismetlik
                egymast, hanem egymast kizaroan allnak.
              */}
              <PickupNotice
                {...pickupNoticeProps(cart?.items ?? [], shippingClass)}
                countryCode={countryCode}
              />
              {/* P4-2: vegyes kosárnál két rendelés lesz, és ezt itt mondjuk ki. */}
              <SplitNotice
                {...splitNoticeProps(
                  cart?.items ?? [],
                  shippingClass,
                  cart?.payment_collection?.payment_sessions?.find(
                    (session) => session.status === "pending",
                  )?.provider_id,
                )}
                kosar={cart}
                countryCode={countryCode}
              />
              {!customer && (
                <SignInPrompt
                  countryCode={countryCode}
                  pontokkal={pontVendegnek}
                />
              )}
            </div>
            <div className="relative mt-8 small:mt-0">
              <div className="sticky top-12 flex flex-col gap-y-4">
                {cart && !digitalis && (
                  <AtvetelFizetes
                    ingyenes={
                      a2?.szallitas
                        ? {
                            sorok: a2.szallitas.sorok,
                            arukOsszege: a2.szallitas.arukOsszege,
                          }
                        : undefined
                    }
                    opciok={szallitasiOpciok}
                    osztaly={szallitasiOsztaly}
                    currencyCode={cart.currency_code}
                    countryCode={countryCode}
                    szetvalasztott={
                      (shippingClass?.split_line_ids?.length ?? 0) > 0
                    }
                    atvetelNelkul={valasztoSorok.length > 0}
                  />
                )}
                {cart && cart.region && (
                  <Summary
                    cart={cart}
                    pontok={pontok}
                    szallitas={
                      valasztoSorok.length > 0
                        ? {
                            sorok: valasztoSorok,
                            csakBolti,
                            szetvalasztott:
                              (shippingClass?.split_line_ids?.length ?? 0) > 0,
                          }
                        : undefined
                    }
                  />
                )}
              </div>
            </div>
          </div>
        ) : (
          <div>
            <EmptyCartMessage countryCode={countryCode} />
          </div>
        )}
      </div>
    </div>
  )
}

export default CartTemplate
