import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import { convertToLocale } from "@lib/util/money"

import { szallitasiSor } from "@lib/util/gls"
import { ingyenesSzerepek } from "@lib/util/szallitas-haladas"
import type { ProductShippingLine } from "@lib/data/product-shipping"
import { KARTYA } from "@modules/common/megjelenes"

import {
  atvetelSorok,
  szallitasiSzerep,
  type SzallitasiOpcioBemenet,
  type SzallitasiOsztaly,
} from "./atvetel-sorok"

/**
 * AZ ÁTVÉTEL ÉS A FIZETÉS DOBOZA A KOSÁR LAP JOBB OSZLOPÁBAN (a terv: egy doboz, alatta az összesítő; task
 * t-20261116-kosar-dobozok). TÁJÉKOZTATÓ, nem választó: a választás a pénztárban marad, ahol a cím is megvan (acrobot, 2026-11-16).
 *
 * ÁTVÉTEL: a bolt saját opciói (név, fix ár vagy "a cím után"), a bolt válaszából (`atvetel-sorok.ts`). Ha a bolt nem válaszolt
 * (`null`) vagy nincs opció, az ÁTVÉTEL rész és vele a doboz NEM jelenik meg: nem állítunk olyat, amit nem tudunk.
 *
 * A BOLTI ÁTVÉTEL FELIRATA UGYANAZ, MINT A PÉNZTÁRBAN (acrobot 54117, a böngészős végigjáráson a kosár "Bolti átvétel", a pénztár "Átvétel üzletben"
 * volt): a pénztár a bolti átvételt a szótár felirata alatt mutatja (`checkoutShipping.storePickup`), a futár-módokat a bolt opció-nevén. A doboz
 * ugyanezt a szabályt követi: a bolt válasza dönti el, MELYIK opció bolti átvétel (`service_zone.fulfillment_set.type === "pickup"`, mérve a
 * teszt Medusán 2026-11-16-án, mező-kérés nélkül is benne van a válaszban), és annak a feliratát a szótár adja, hu és en nyelven.
 *
 * VEGYES KOSÁR (élő állat + kiszállítható tétel): a bolt a kiszállítható rendelés opcióit adja (mérve a teszt Medusán, 2026-11-16:
 * bolti átvétel + GLS + Foxpost, `shipping_class: NORMAL` és a `split_line_ids` az élő állat sorát nevezi), a `SplitNotice` pedig
 * két rendelést mond. A doboz ilyenkor kimondja, hogy a futár-módok csak a kiszállítandó rendelésre vonatkoznak (barracuda, #787).
 *
 * INGYENES SOR (A v2, Balázs 2026-12-14 07:46 UTC: "a szállítási lehetőségeknél jelezni, hogy a Foxpost már ingyenes"): ha a hívó megadja a bolt
 * ingyenes-határait és a kosár áruösszegét (`ingyenes`), egy sor "Ingyenes" (zöld), ahol a kosár ELÉRTE a szolgáltató határát, és a bolti átvétel is, ahol a bolt fix ára
 * nulla. Csak ahol az ár tényleg a címtől függ, marad "Az ár a cím megadása után látszik". A határ és az összeg a bolté, a doboz nem számol sajátot.
 *
 * FIZETÉS: EGY MONDAT, mód- és számlista nélkül. Mérve a teszt Medusán (2026-11-16): a `GET /store/payment-options` cím és
 * szállítási választás nélküli kosárra üres listát ad (a backend a választott szállítási opcióból dönti el, mi engedett), tehát a
 * kosár lap módokat NEM tud adatból felsorolni, és kitalálni sem szabad.
 */
export default async function AtvetelFizetes({
  opciok,
  currencyCode,
  countryCode,
  szetvalasztott = false,
  osztaly = null,
  ingyenes,
  atvetelNelkul = false,
}: {
  /** the A v2 shipping choice in the summary replaces the "Átvétel" part; only the payment sentence stays */
  atvetelNelkul?: boolean
  /** the shop's free-shipping lines and the cart's goods total (A v2 only); missing: the rows as before */
  ingyenes?: {
    sorok: readonly ProductShippingLine[] | null
    arukOsszege: number | null
  }
  /** a penztar osztalyozasa (Foxpost, GLS pont es haz): ebbol a szotar adja a mod nevet; `null`: a bolt neve */
  osztaly?: SzallitasiOsztaly | null
  /** a vegyes kosar (elo allat + kiszallithato) ket rendelesre bomlik: a futar-modok csak a kiszallitando reszre vonatkoznak */
  szetvalasztott?: boolean
  opciok: readonly SzallitasiOpcioBemenet[] | null | undefined
  currencyCode: string
  countryCode: string
}) {
  const sorok = atvetelSorok(opciok, osztaly)
  if (sorok.length === 0) return null
  const t = await vevoiForditas(localeOf(countryCode))
  const ingyenesSet = ingyenes
    ? ingyenesSzerepek(ingyenes.sorok, ingyenes.arukOsszege)
    : null

  return (
    <section
      className={`${KARTYA} flex flex-col gap-5 p-5`}
      data-testid="atvetel-fizetes"
    >
      {atvetelNelkul ? null : (
        <div className="flex flex-col gap-2" data-testid="atvetel-resz">
          <h2 className="text-h3 text-tk-ink">{t("cartPage.atvetelTitle")}</h2>
          <ul className="flex flex-col gap-2 text-body text-tk-ink">
            {sorok.map((sor) => (
              <li
                key={sor.azonosito}
                className="flex flex-wrap justify-between gap-x-4"
                data-testid="atvetel-sor"
              >
                <span>
                  {sor.bolti
                    ? t("checkoutShipping.storePickup")
                    : sor.fajta === "foxpost"
                      ? t("cartPage.atvetelFoxpost")
                      : sor.fajta
                        ? szallitasiSor(sor.fajta, t).nev
                        : sor.nev}
                </span>
                {(() => {
                  const szerep = szallitasiSzerep(sor.fajta)
                  const ingyenesSor =
                    ingyenesSet !== null &&
                    ((sor.ar.tipus === "fix" && sor.ar.osszeg === 0) ||
                      (szerep !== null && ingyenesSet.has(szerep)))
                  return ingyenesSor ? (
                    <span
                      className="font-semibold text-tk-ok"
                      data-testid="atvetel-ingyenes"
                    >
                      {t("cartPage.atvetelIngyenes")}
                    </span>
                  ) : (
                    <span className="text-tk-muted">
                      {sor.ar.tipus === "fix"
                        ? convertToLocale({
                            amount: sor.ar.osszeg,
                            currency_code: currencyCode,
                          })
                        : t("cartPage.atvetelArCimUtan")}
                    </span>
                  )
                })()}
              </li>
            ))}
          </ul>
          {szetvalasztott && (
            <p
              className="text-small text-tk-muted"
              data-testid="atvetel-futar-resz"
            >
              {t("cartPage.atvetelFutarResz")}
            </p>
          )}
          <p className="text-small text-tk-muted">
            {t("cartPage.atvetelLabjegyzet")}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-2" data-testid="fizetes-resz">
        <h2 className="text-h3 text-tk-ink">{t("cartPage.fizetesTitle")}</h2>
        <p className="text-body text-tk-muted">{t("cartPage.fizetesSzoveg")}</p>
      </div>
    </section>
  )
}
