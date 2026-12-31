import { ajandekkartyaJovairas } from "@lib/util/ajandekkartya"
import {
  lemondvaCimke,
  rendelesPenzNelkulLemondott,
  rendelesVegosszeg,
} from "@lib/util/penz-nelkul"
import { HttpTypes } from "@medusajs/types"

import { translator, type Translate } from "@lib/i18n/dictionary"
import { DEFAULT_LOCALE, type Locale } from "@lib/i18n/locale"
import { cimSor } from "@lib/util/cim"
import { teljesNev } from "@lib/util/penztar-cim"
import { lemondott } from "@lib/util/lemondott-rendeles"
import { convertToLocale } from "@lib/util/money"
import {
  fizetesiMod,
  osszesitoSorok,
  termekTetelek,
  vegosszegCimke,
} from "@lib/util/rendeles-reszletek"
import {
  fizetesiAllapot,
  allapotFelirat,
  rendelesDatum,
  rendelesDatumRovid,
  rendelesSzam,
  type UzletiAllapot,
} from "@lib/util/rendelesek"
import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"
import { atveteliPontSora } from "@lib/util/sikeroldal"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import VisszajaroLista from "@modules/common/components/visszajaro"
import { visszajaroSorok } from "@lib/util/visszajaro"
import type { OwnWithdrawalState } from "@lib/util/withdrawal"
import RendelesElallas from "../rendeles-elallas"
import { CEG } from "@modules/layout/templates/footer/hivatkozasok"

import { AllapotCimke } from "../rendelesek"

type Rendeles = HttpTypes.StoreOrder

const Kartya = ({
  children,
  className = "",
  ...props
}: React.HTMLAttributes<HTMLElement>) => (
  <section
    className={
      "fiok-kartya flex flex-col border border-acr-line bg-acr-white p-[14px] small:p-[18px] " +
      className
    }
    {...props}
  >
    {children}
  </section>
)

const Sor = ({ cimke, ertek }: { cimke: string; ertek: string }) => (
  <div className="flex items-center justify-between gap-3 text-[12.5px] leading-[16px] small:text-[13px] small:leading-[17px]">
    <span className="text-acr-slate">{cimke}</span>
    <span className="font-medium text-acr-ink">{ertek}</span>
  </div>
)

/**
 * A RENDELES RESZLETEI (P5, 249:96; mobilon 249:252).
 *
 * Fej: "RENDELÉSEM", a rendelesszam (600/36, mobilon 24) az allapot
 * cimkejevel, alatta datum, fizetesi mod, vegosszeg es fizetesi allapot.
 * Balra (872) Teljesítés es Tételek, jobbra (404) Összesítés, Számlázás es a
 * "Kérdésed van?" doboz. Mobilon a keret fizetesi dobozzal indit (249:262), es
 * a kerdes gomb (249:303).
 *
 * Ami nem epul (docs/P5-LEFT-OUT.md): a szallitasi csoportok (P4), a
 * csomagkovetes, a "Számla letöltése" (nincs szamla-adat).
 */
export default function RendelesReszletek({
  rendeles,
  allapot,
  par = null,
  elallas = null,
  t = translator(DEFAULT_LOCALE),
  locale = DEFAULT_LOCALE,
}: {
  rendeles: Rendeles
  allapot: UzletiAllapot | null
  /** The page's translator and language (the page knows them from its route); Hungarian by default. */
  t?: Translate
  locale?: Locale
  /**
   * P4-2: a rendelés párja ugyanabból a leadásból (a vegyes kosár kiszállított
   * és bolti átvételes rendelése), a felirattal és a részletei azonosítójával.
   */
  par?: { id: string; felirat: string } | null
  /**
   * V0.3: az elallas blokk allapota a boltbol (elo allat jelzo es a leadott nyilatkozatok); `null`, ha nincs tiszta
   * valasz (regi bolt, hiba): akkor a blokk SEMMIT nem rajzol.
   */
  elallas?: OwnWithdrawalState | null
}) {
  const penz = (osszeg: number | null | undefined) =>
    convertToLocale({
      amount: osszeg ?? 0,
      currency_code: rendeles.currency_code,
    })
  const mod = fizetesiMod(rendeles, t)
  const fizetesiSzo = fizetesiAllapot(
    rendeles.payment_status,
    t,
    allapot?.payment_kind ?? null,
    allapot?.status ?? null,
    rendeles.total,
    {
      ajandekkartya: !!ajandekkartyaJovairas(rendeles),
      lemondott: rendeles.status === "canceled",
    },
  )
  // lemondott, es penz nem mozgott rajta: "Lemondva", fizetesi sor nelkul (kartya f1e2f861)
  const penzNelkul = rendelesPenzNelkulLemondott(rendeles, allapot)
  // a lemondott rendeles reszeit kulon sorok mondjak, a fizetesi allapot egy szava helyett (kartya e909a98d)
  const visszajaro = visszajaroSorok(
    allapot?.refunds,
    t,
    rendeles.currency_code,
  )
  const fizetes = penzNelkul || visszajaro.length ? "" : fizetesiSzo
  const cimke = lemondvaCimke(rendeles, allapot, penzNelkul)
  const vegosszeg = rendelesVegosszeg(rendeles, allapot)
  const szam = rendelesSzam(rendeles.display_id)
  const tetelek = termekTetelek(rendeles)
  const szallitas = rendeles.shipping_methods?.[0]
  // the parcel point the buyer chose: the method's name alone ("Foxpost csomagpont") does not say WHERE the parcel waits
  const atveteliPont = atveteliPontSora(rendeles)
  // az ajandekkartya e-mailben megy: se szallitasi mod, se szallitasi cim (kartya 125456f5)
  const digitalis = digitalisKosar({ items: tetelek })
  const szallitasiCim = digitalis ? null : rendeles.shipping_address
  const szamlazasi = rendeles.billing_address
  const levelCim = `mailto:${CEG.email}?subject=${encodeURIComponent(t("account.orderDetails.mailSubject", { number: szam }))}`
  const adoszam =
    typeof szamlazasi?.metadata?.tax_id === "string"
      ? (szamlazasi.metadata.tax_id as string)
      : ""

  return (
    <div
      className="flex flex-col gap-3 font-acr-sans small:gap-[18px]"
      data-testid="rendeles-reszletek-lap"
    >
      <LocalizedClientLink
        href="/account/orders"
        className="self-start text-[12.5px] leading-[16px] text-acr-slate underline underline-offset-2 hover:text-acr-ink"
        data-testid="vissza-rendelesekhez"
      >
        {t("account.orderDetails.back")}
      </LocalizedClientLink>

      {/* FEJ (249:110; mobilon 249:257) */}
      <header className="flex flex-col gap-[6px] small:gap-[7px]">
        <p className="text-[10.5px] font-semibold uppercase leading-[14px] tracking-[1.1px] text-acr-heritage">
          {t("account.orderDetails.eyebrow")}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <h1
            className="text-[24px] font-semibold leading-[31px] text-acr-ink small:text-[36px] small:leading-[47px]"
            data-testid="rendeles-szam"
          >
            {szam}
          </h1>
          {/* Mobilon (249:257) a fejben nincs cimke: az allapot a Teljesítés dobozban all. */}
          {cimke ? (
            <span className="hidden small:inline-flex">
              <AllapotCimke allapot={cimke} t={t} />
            </span>
          ) : null}
        </div>
        <p
          className="text-[12.5px] leading-[16px] text-acr-slate small:text-[14px] small:leading-[18px]"
          data-testid="rendeles-fej-sor"
        >
          <span className="small:hidden">
            {rendelesDatumRovid(rendeles.created_at, locale)}
          </span>
          <span className="hidden small:inline">
            {rendelesDatum(rendeles.created_at, locale)}
          </span>
          {mod && !penzNelkul ? (
            <span className="hidden small:inline">{` · ${mod}`}</span>
          ) : null}
          {` · ${penz(vegosszeg)}`}
          {fizetes ? ` · ${fizetes}` : ""}
        </p>
        {par ? (
          <LocalizedClientLink
            href={`/account/orders/details/${par.id}`}
            className="self-start text-[12.5px] leading-[16px] text-acr-ink underline underline-offset-2 hover:text-acr-heritage small:text-[14px] small:leading-[18px]"
            data-testid="rendeles-kapcsolt"
          >
            {par.felirat}
          </LocalizedClientLink>
        ) : null}
      </header>

      {/* MOBIL FIZETESI DOBOZ (249:262) */}
      {penzNelkul ? null : (
        <div className="flex flex-col gap-2 border border-acr-line bg-acr-mist p-[14px] small:hidden">
          <p className="text-[16px] font-semibold leading-[21px] text-acr-ink first-letter:uppercase">
            {fizetes || t("account.orderDetails.payment")}
          </p>
          <p className="text-[12.5px] leading-[16px] text-acr-slate">
            {[mod, penz(vegosszeg)].filter(Boolean).join(" · ")}
          </p>
          <VisszajaroLista
            refunds={allapot?.refunds}
            currencyCode={rendeles.currency_code}
            t={t}
            className="gap-1 text-[12.5px] leading-[16px] text-acr-ink"
          />
        </div>
      )}

      <div className="flex flex-col gap-3 small:grid small:grid-cols-[minmax(0,872fr)_minmax(0,404fr)] small:items-start small:gap-7">
        <div className="flex flex-col gap-3 small:gap-[18px]">
          {/* TELJESITES (249:119) */}
          <Kartya
            className="gap-[10px] small:gap-3"
            data-testid="rendeles-teljesites"
          >
            <h2 className="text-[18px] font-semibold leading-[23px] text-acr-ink small:text-[23px] small:leading-[30px]">
              {t("account.orderDetails.fulfilment")}
            </h2>
            <div className="flex flex-col gap-1 small:gap-[7px] small:border small:border-acr-line small:bg-acr-mist small:p-[14px]">
              <div className="flex items-center gap-[10px]">
                <p className="text-[10px] font-semibold uppercase leading-[13px] text-acr-heritage">
                  {t(
                    digitalis
                      ? "account.orderDetails.giftCard"
                      : "account.orderDetails.shipping",
                  )}
                </p>
                {cimke ? (
                  <span className="hidden small:inline-flex">
                    <AllapotCimke allapot={cimke} t={t} />
                  </span>
                ) : null}
              </div>
              {/* lemondott ajandekkartyat nem kuldunk: akkor nincs ilyen sor */}
              {digitalis &&
              lemondott(
                rendeles.status === "canceled",
                allapot?.status,
              ) ? null : (
                <p className="text-[13.5px] font-semibold leading-[18px] text-acr-ink small:text-[15px] small:leading-[20px]">
                  {digitalis
                    ? t("orderConfirmed.giftCardByEmail")
                    : (szallitas?.name ??
                      t("account.orderDetails.noShippingMethod"))}
                </p>
              )}
              {atveteliPont ? (
                <p
                  className="text-[12.5px] leading-[16px] text-acr-ink"
                  data-testid="rendeles-atveteli-pont"
                >
                  {atveteliPont}
                </p>
              ) : null}
              {cimke ? (
                <p className="text-[11.8px] leading-[15px] text-acr-slate small:hidden">
                  {allapotFelirat(cimke, t)}
                </p>
              ) : null}
              <p className="hidden text-[12.5px] leading-[16px] text-acr-slate small:block">
                {tetelek
                  .map((tetel) => tetel.product_title ?? tetel.title)
                  .join(" + ")}
              </p>
              {szallitasiCim ? (
                <p className="hidden text-[12.3px] leading-[19px] text-acr-slate small:block">
                  {t("account.orderDetails.shippingAddress", {
                    address: cimSor(szallitasiCim),
                  })}
                </p>
              ) : null}
            </div>
          </Kartya>

          {/* TETELEK (249:145) */}
          <Kartya className="gap-3" data-testid="rendeles-tetelek">
            <h2 className="text-[18px] font-semibold leading-[23px] text-acr-ink small:text-[23px] small:leading-[30px]">
              {t("account.orderDetails.items")}
            </h2>
            <ul className="flex flex-col">
              {tetelek.map((tetel) => (
                <li
                  key={tetel.id}
                  className="flex items-center gap-[10px] border-b border-acr-line py-[15px] last:border-b-0"
                >
                  <span className="min-w-0 flex-1 text-[14px] font-semibold leading-[18px] text-acr-ink">
                    {tetel.product_title ?? tetel.title}
                  </span>
                  <span className="shrink-0 text-[12.5px] leading-[16px] text-acr-slate">
                    {t("account.orderDetails.itemQty", {
                      count: tetel.quantity ?? 0,
                    })}
                  </span>
                  <span className="shrink-0 text-[14px] font-medium leading-[18px] text-acr-ink">
                    {penz(tetel.total)}
                  </span>
                </li>
              ))}
            </ul>
          </Kartya>

          {/* ELALLAS (V0.3) */}
          {elallas ? (
            <RendelesElallas
              orderId={rendeles.id}
              orderNumber={String(rendeles.display_id)}
              items={tetelek.map((tetel) => ({
                id: tetel.id,
                title: tetel.product_title ?? tetel.title ?? "",
                quantity: tetel.quantity ?? 0,
              }))}
              liveAnimal={elallas.liveAnimal}
              initialWithdrawals={elallas.withdrawals}
              cancelledBeforeDispatch={elallas.cancelledBeforeDispatch}
            />
          ) : null}
        </div>

        <div className="flex flex-col gap-3 small:gap-[14px]">
          {/* OSSZESITES (249:172) */}
          <Kartya
            className="gap-2 small:gap-3"
            data-testid="rendeles-osszesites"
          >
            <h2 className="text-[18px] font-semibold leading-[23px] text-acr-ink small:text-[22px] small:leading-[29px]">
              {t("account.orderDetails.summary")}
            </h2>
            {osszesitoSorok(rendeles, t, locale).map((s) => (
              <Sor key={s.cimke} cimke={s.cimke} ertek={penz(s.osszeg)} />
            ))}
            <div className="h-px bg-acr-line" />
            <Sor
              // penz nem mozgott: a Medusa "captured" szava ellenere sincs mit "fizetettnek" mondani
              cimke={vegosszegCimke(
                penzNelkul ? null : rendeles.payment_status,
                t,
              )}
              ertek={penz(vegosszeg)}
            />
            {penzNelkul ? null : (
              <div className="hidden flex-col gap-3 small:flex">
                {visszajaro.length && !mod ? null : (
                  <Sor
                    cimke={t("account.orderDetails.payment")}
                    ertek={[mod, fizetes].filter(Boolean).join(" · ")}
                  />
                )}
                {visszajaro.map((s) => (
                  <Sor key={s.cimke} cimke={s.cimke} ertek={s.ertek} />
                ))}
              </div>
            )}
          </Kartya>

          {/* SZAMLAZAS (249:193) */}
          {szamlazasi ? (
            <Kartya className="gap-2" data-testid="rendeles-szamlazas">
              <h2 className="text-[18px] font-semibold leading-[23px] text-acr-ink small:text-[20px] small:leading-[26px]">
                {t("account.orderDetails.billing")}
              </h2>
              <p className="text-[13.5px] font-semibold leading-[18px] text-acr-ink">
                {szamlazasi.company ||
                  teljesNev(
                    szamlazasi.first_name,
                    szamlazasi.last_name,
                    locale,
                  )}
              </p>
              <p className="text-[12.5px] leading-[16px] text-acr-slate">
                {cimSor(szamlazasi)}
              </p>
              {adoszam ? (
                <p className="text-[12.5px] leading-[16px] text-acr-slate">
                  {adoszam}
                </p>
              ) : null}
            </Kartya>
          ) : null}

          {/* KERDES (249:200; mobilon gomb, 249:303) */}
          <section className="hidden flex-col gap-2 border border-acr-line bg-acr-mist p-[18px] small:flex">
            <h2 className="text-[15px] font-semibold leading-[20px] text-acr-ink">
              {t("account.orderDetails.question")}
            </h2>
            <p className="text-[12.5px] leading-[16px] text-acr-slate">
              {t("account.orderDetails.questionText")}{" "}
              <a
                href={levelCim}
                className="underline underline-offset-2 hover:text-acr-ink"
              >
                {CEG.email}
              </a>
            </p>
          </section>
          <a
            href={levelCim}
            className="fiok-gomb flex h-[44px] items-center justify-center bg-acr-heritage text-[13px] font-semibold text-acr-white small:hidden"
            data-testid="rendeles-kerdes"
          >
            {t("account.orderDetails.questionButton")}
          </a>
        </div>
      </div>
    </div>
  )
}
