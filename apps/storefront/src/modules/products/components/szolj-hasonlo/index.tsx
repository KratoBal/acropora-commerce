"use client"

import { useActionState } from "react"
import { useTranslateFor } from "@lib/i18n/use-translate"

import { szoljFeliratkozasAkcio } from "@lib/data/szolj-hasonlo"
import type { Locale } from "@lib/i18n/locale"
import { jogiOldal } from "@lib/util/fogyasztobarat"
import type { SzoljFajta } from "@lib/util/szolj-hasonlo"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_PRIMARY } from "@modules/common/megjelenes"

const MEZO =
  "h-[52px] w-full min-w-0 rounded-[var(--r-btn)] border px-4 txt-small outline-none focus-visible:ring-2"

/**
 * "SZÓLJ, HA JÖN HASONLÓ" (V2.4, kartya 0c1265d2): az eladott egyedi darab
 * lapjan, a most kaphato hasonlok alatt. Egy e-mail-cim es a hozzajarulas; a
 * darab azonositoja rejtett mezo, a fajt a bolt a termek sajat cimebol olvassa.
 * A hozzajarulas mondata betura a bolt rogzitett mondata, a tajekoztato linkje
 * utana all (a hirlevel-sor tartalek alakja), tehat a latott es a rogzitett
 * mondat ugyanaz.
 *
 * Kapcsolo mogott (`szoljBekapcsolva`): a hivo dont, ez a komponens mindig rajzol.
 */
export default function SzoljHasonlo({
  termekId,
  locale = "hu",
  fajta = "species",
}: {
  termekId: string
  locale?: Locale
  /**
   * Mire varunk (V2.6 S3b): a FAJRA ("Szólj, ha jön hasonló", az eladott egyedi darab lapjan) vagy pontosan erre a TERMEKRE
   * ("Értesíts, ha megérkezik", egy uton levo allat). A mezo-nevek ugyanazok; a szoveg es a hozzajarulas mondata mas.
   */
  fajta?: SzoljFajta
}) {
  const t = useTranslateFor(locale)
  const termekre = fajta === "product"
  const [allapot, kuld, folyamatban] = useActionState(
    szoljFeliratkozasAkcio,
    null,
  )
  const beirt = allapot?.allapot === "hiba" ? allapot.ertekek : undefined

  return (
    <section
      className="product-page-constraint mt-12 flex max-w-[640px] flex-col gap-y-4"
      aria-labelledby="szolj-hasonlo-cim"
      data-testid="szolj-hasonlo"
    >
      <h2 id="szolj-hasonlo-cim" className="text-xl-semi text-ui-fg-base">
        {t(termekre ? "stockAlert.productTitle" : "stockAlert.title")}
      </h2>
      {allapot?.allapot === "kesz" ? (
        <p
          role="status"
          className="txt-medium"
          data-testid="szolj-hasonlo-kesz"
        >
          {t(termekre ? "stockAlert.productDone" : "stockAlert.done")}
        </p>
      ) : (
        <form action={kuld} className="flex flex-col gap-3" noValidate>
          <p className="txt-medium text-gray-600">
            {t(termekre ? "stockAlert.productText" : "stockAlert.text")}
          </p>
          <input type="hidden" name="product_id" value={termekId} />
          <input type="hidden" name="kind" value={fajta} />
          <input type="hidden" name="locale" value={locale} />
          <div className="flex flex-col gap-3 small:flex-row">
            <input
              name="email"
              type="email"
              aria-label={t("stockAlert.email")}
              placeholder={t("stockAlert.email")}
              autoComplete="email"
              required
              maxLength={254}
              defaultValue={beirt?.email}
              className={MEZO}
              style={{
                background: "var(--terv-hatter-lap)",
                color: "var(--terv-szoveg)",
                borderColor: "var(--terv-keret)",
              }}
            />
            <button
              type="submit"
              disabled={folyamatban}
              // the shop's one orange button, 19 px / 700: a small white label on orange measured 3,28:1 (Picasso 2026-12-28, row 12)
              className={`${BTN_PRIMARY} shrink-0 disabled:opacity-60`}
            >
              {t("stockAlert.button")}
            </button>
          </div>
          <label className="erintocel-sor flex items-start gap-2 txt-small">
            <input
              type="checkbox"
              name="consent"
              required
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            <span>
              <span data-testid="szolj-hasonlo-hozzajarulas">
                {t(
                  termekre ? "stockAlert.productConsent" : "stockAlert.consent",
                )}
              </span>{" "}
              <LocalizedClientLink
                href={jogiOldal("adatkezeles")}
                className="underline"
                data-testid="szolj-hasonlo-adatkezeles"
              >
                {t("stockAlert.policyLink")}
              </LocalizedClientLink>
            </span>
          </label>
          {allapot?.allapot === "hiba" ? (
            <p
              role="alert"
              className="txt-small"
              data-testid="szolj-hasonlo-hiba"
            >
              {allapot.uzenet}
            </p>
          ) : null}
        </form>
      )}
    </section>
  )
}
