"use client"
import { lepesCim } from "@lib/util/lepes-cim"
import { setAddresses } from "@lib/data/cart"
import useToggleState from "@lib/hooks/use-toggle-state"
import { useLocale, useTranslate } from "@lib/i18n/use-translate"
import compareAddresses from "@lib/util/compare-addresses"
import {
  mentCimSzerkeszteset,
  olvasCimSzerkeszteset,
  penztarUrlapKosar,
  torolCimSzerkeszteset,
} from "@lib/util/penztar-cim-elovalasztas"
import { bongeszoTarolo } from "@lib/util/szallitas-megerosites"
import { orszagNev, teljesNev, varosSor } from "@lib/util/penztar-cim"
import { CheckCircleSolid } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { useA2 } from "@modules/common/a2-context"
import { KARTYA, LINK } from "@modules/common/megjelenes"
import Spinner from "@modules/common/icons/spinner"
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation"
import { useActionState, useEffect, useMemo, useRef, useState } from "react"
import type { CegTalalat } from "@lib/util/ceg-adat"
import BillingAddress from "../billing_address"
import ErrorMessage from "../error-message"
import { PenztarGomb } from "../penztar-mezo"
import ShippingAddress, { elotoltottAdoszam } from "../shipping-address"

const CIM_CIM =
  "flex flex-row items-center gap-x-2 text-[22px] font-normal leading-[28px] text-acr-ink small:text-[26px] small:leading-[32px]"
const KICSI_CIM =
  "mb-1 text-[12px] font-medium uppercase leading-[16px] tracking-[1.8px] text-acr-slate"
// A v2: mondatkezdo cimke szerep, halvany (nem ritkitott nagybetu)
const KICSI_CIM_A2 = "mb-1 font-text text-label text-tk-muted"
const SOR = "text-[14px] leading-[22px] text-acr-ink"

/** A cím lépés: nyitva az űrlap (`?step=address`), zárva az összefoglaló. A beküldés és a mezők nevei változatlanok. */
const Addresses = ({
  cart,
  customer,
  digitalis = false,
}: {
  cart: HttpTypes.StoreCart | null
  customer: HttpTypes.StoreCustomer | null
  /** Csak ajandekkartya a kosarban (fc2b3d19, S4): a cim a szamlazasi cim, utana a fizetes jon. */
  digitalis?: boolean
}) => {
  const t = useTranslate()
  const a2 = useA2()
  const locale = useLocale()
  const { countryCode } = useParams()
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const isOpen = searchParams.get("step") === "address"

  /*
    A BELEPETT VEVO MENTETT CIMEVEL INDUL AZ URLAP (acrobot 75929, `penztar-cim-elovalasztas`): a kosar regi cime csak akkor marad, ha a vevo ebben a bongeszo munkamenetben mar elkuldte a cimlepest
    (a bongeszo-tarolo az elso kirajzolas utan olvashato: ha igen, az urlap az elmentett kosar-cimmel ujraindul). A kozos allapotok (a "megegyezik" pipa, a ceges pipa) ugyanebbol a kezdoertekbol indulnak.
  */
  const [szerkesztve, setSzerkesztve] = useState(false)
  const urlapKosar = useMemo(
    () => penztarUrlapKosar(cart, customer, szerkesztve),
    [cart, customer, szerkesztve],
  )
  const kezdoCim = (k: HttpTypes.StoreCart | null) =>
    k?.shipping_address && k?.billing_address
      ? compareAddresses(k.shipping_address, k.billing_address)
      : true

  const {
    state: sameAsBilling,
    toggle: toggleSameAsBilling,
    open: sameOpen,
    close: sameClose,
  } = useToggleState(kezdoCim(urlapKosar))

  // CEGES VASARLAS (c977aed2): a pipa allapota a ket urlap-resznek kozos (a szallitasi cim resze rajzolja, a kulon szamlazasi cim
  // cegneve ettol kotelezo); ha a kosaron mar van adoszam, kezdetben be van jelolve
  const [ceges, setCeges] = useState(
    () => elotoltottAdoszam(urlapKosar, customer).length > 0,
  )

  // a vevo mar elkuldte a cimet ebben a menetben: az urlap az elmentett kosar-cimmel indul (egyszer, az elso olvasas utan)
  const elsoOlvasas = useRef(true)
  useEffect(() => {
    if (!cart?.id) return
    let volt = false
    try {
      volt = olvasCimSzerkeszteset(bongeszoTarolo(), cart.id)
    } catch {
      // nincs tarolo: a mentett cim marad
    }
    if (volt && elsoOlvasas.current) {
      elsoOlvasas.current = false
      setSzerkesztve(true)
      if (kezdoCim(cart)) sameOpen()
      else sameClose()
      setCeges(elotoltottAdoszam(cart, customer).length > 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart?.id])

  // az adoszambol a NAV-ban talalt ceg (acrobot 75504): a szallitasi cim urlapja jelzi, a kulon szamlazasi cim urlapja ebbol tolt (`id`: minden uj talalat uj jelzes)
  const [ceg, setCeg] = useState<(CegTalalat & { id: number }) | null>(null)

  const handleEdit = () => {
    router.push(pathname + "?step=address")
  }

  // a cimlepes elkuldese: a vevo ebben a menetben szerkesztette a cimet, a kosar cime innentol az o cime; ha a beküldés hibával tér vissza (hiányzó mező), a jelölés visszaáll, és a mentett cím jön újra
  const [message, formAction] = useActionState(
    async (elozo: unknown, adat: FormData) => {
      let elotte = false
      try {
        if (cart?.id) {
          elotte = olvasCimSzerkeszteset(bongeszoTarolo(), cart.id)
          mentCimSzerkeszteset(bongeszoTarolo(), cart.id)
        }
      } catch {
        // nincs tarolo: a kovetkezo belepesnel a mentett cim jon
      }
      const eredmeny = await setAddresses(elozo, adat)
      if (eredmeny && cart?.id && !elotte) {
        try {
          torolCimSzerkeszteset(bongeszoTarolo(), cart.id)
        } catch {
          // nincs tarolo
        }
      }
      return eredmeny
    },
    null,
  )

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
          {...lepesCim("address")}
          className={
            a2
              ? "flex flex-row items-center gap-x-2 font-text text-h2 text-tk-ink"
              : CIM_CIM
          }
        >
          {t(
            digitalis
              ? "checkoutPage.billingAddress"
              : "checkoutPage.shippingAddress",
          )}
          {!isOpen && <CheckCircleSolid />}
        </h2>
        {!isOpen && cart?.shipping_address && (
          <button
            onClick={handleEdit}
            className={
              a2
                ? `${LINK} inline-flex min-h-[var(--touch)] items-center font-text text-body`
                : "text-[14px] font-medium leading-[22px] text-acr-ocean underline"
            }
            data-testid="edit-address-button"
          >
            {t("checkoutPage.edit")}
          </button>
        )}
      </div>
      {isOpen ? (
        <form action={formAction}>
          {/* the page's own segment (`en-hu`): the action redirects to the next step in the same language */}
          <input
            type="hidden"
            name="page_segment"
            value={String(countryCode ?? "hu")}
          />
          {digitalis ? (
            <input type="hidden" name="digitalis" value="1" />
          ) : null}
          <ShippingAddress
            key={szerkesztve ? "szerkesztett" : "mentett"}
            customer={customer}
            checked={sameAsBilling}
            onChange={toggleSameAsBilling}
            ceges={ceges}
            onCegesChange={() => setCeges((elozo) => !elozo)}
            cart={urlapKosar}
            digitalis={digitalis}
            onCegAdat={(talalat) =>
              setCeg({ ...talalat, id: (ceg?.id ?? 0) + 1 })
            }
          />

          {!sameAsBilling && !digitalis && (
            <div>
              <h2
                className={
                  a2
                    ? "pb-4 pt-6 font-text text-h2 text-tk-ink"
                    : CIM_CIM + " pb-4 pt-6"
                }
              >
                {t("checkoutPage.billingAddress")}
              </h2>

              <BillingAddress
                key={szerkesztve ? "szerkesztett" : "mentett"}
                cart={urlapKosar}
                cegesKotelezo={ceges}
                cegAdat={ceg}
              />
            </div>
          )}
          <PenztarGomb className="mt-6" data-testid="submit-address-button">
            {t(
              digitalis
                ? "checkoutShipping.toPayment"
                : "checkoutPage.toShipping",
            )}
          </PenztarGomb>
          <ErrorMessage error={message} data-testid="address-error-message" />
        </form>
      ) : cart && cart.shipping_address ? (
        <div className="grid grid-cols-1 gap-6 small:grid-cols-3">
          <div data-testid="shipping-address-summary">
            <p className={a2 ? KICSI_CIM_A2 : KICSI_CIM}>
              {t("checkoutPage.shippingAddress")}
            </p>
            <p className={SOR}>
              {teljesNev(
                cart.shipping_address.first_name,
                cart.shipping_address.last_name,
                locale,
              )}
            </p>
            <p className={SOR}>
              {cart.shipping_address.address_1}{" "}
              {cart.shipping_address.address_2}
            </p>
            <p className={SOR}>
              {varosSor(
                cart.shipping_address.postal_code,
                cart.shipping_address.city,
              )}
            </p>
            <p className={SOR}>
              {orszagNev(cart.shipping_address.country_code, locale)}
            </p>
          </div>

          <div data-testid="shipping-contact-summary">
            <p className={a2 ? KICSI_CIM_A2 : KICSI_CIM}>
              {t("checkoutPage.contact")}
            </p>
            <p className={SOR}>{cart.shipping_address.phone}</p>
            <p className={SOR}>{cart.email}</p>
          </div>

          <div data-testid="billing-address-summary">
            <p className={a2 ? KICSI_CIM_A2 : KICSI_CIM}>
              {t("checkoutPage.billingAddress")}
            </p>
            {cart.billing_address?.company ? (
              <p className={SOR} data-testid="szamlazasi-cegnev">
                {cart.billing_address.company}
              </p>
            ) : null}
            {elotoltottAdoszam(cart, null) ? (
              <p className={SOR} data-testid="szamlazasi-adoszam">
                {t("checkoutPage.taxIdSummary")}:{" "}
                {elotoltottAdoszam(cart, null)}
              </p>
            ) : null}
            {sameAsBilling ? (
              <p className={SOR}>{t("checkoutPage.sameAddress")}</p>
            ) : (
              <>
                <p className={SOR}>
                  {teljesNev(
                    cart.billing_address?.first_name,
                    cart.billing_address?.last_name,
                    locale,
                  )}
                </p>
                <p className={SOR}>
                  {cart.billing_address?.address_1}{" "}
                  {cart.billing_address?.address_2}
                </p>
                <p className={SOR}>
                  {varosSor(
                    cart.billing_address?.postal_code,
                    cart.billing_address?.city,
                  )}
                </p>
                <p className={SOR}>
                  {orszagNev(cart.billing_address?.country_code, locale)}
                </p>
              </>
            )}
          </div>
        </div>
      ) : (
        <div>
          <Spinner />
        </div>
      )}
    </section>
  )
}

export default Addresses
