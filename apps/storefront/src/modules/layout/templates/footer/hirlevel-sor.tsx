"use client"

import { useActionState } from "react"
import { useTranslateFor } from "@lib/i18n/use-translate"

import { hirlevelFeliratkozasAkcio } from "@lib/data/hirlevel"
import { type Translate } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import { jogiOldal } from "@lib/util/fogyasztobarat"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import { hozzajarulasLinkkel, type HirlevelAdat } from "./hirlevel-adat"

const MEZO =
  "h-11 w-full min-w-0 border px-4 txt-small outline-none focus-visible:ring-2"

/**
 * A HIRLEVEL-SOR A LABLEC FOLOTT (Balazs, 2026-10-27, kirakat-lablec-kep; a
 * regi bolt lablece): cim, szoveg, nev, e-mail, a hozzajarulas szovege az
 * Adatkezelesi tajekoztato linkjevel, es a gomb. A szovegeket az OS adja; a
 * mezok es a link rogzitettek.
 *
 * A feliratkozas a teszt bolt sajat listajaba megy, level nem megy ki (#577).
 */
export function HirlevelSor({
  hirlevel,
  locale = "hu",
  a2 = false,
}: {
  /** Az A v2 megjelenes (a kapcsolo mogott, a `Footer` adja): h2 cim, korvonalas gomb. Hianyzik: a regi. */
  a2?: boolean
  hirlevel: HirlevelAdat
  /** A lap nyelve; a szerveroldali akcio ugyanezen a nyelven ad hibauzenetet. */
  locale?: Locale
}) {
  const t = useTranslateFor(locale)
  const [allapot, kuld, folyamatban] = useActionState(
    hirlevelFeliratkozasAkcio,
    null,
  )
  const beirt = allapot?.allapot === "hiba" ? allapot.ertekek : undefined

  return (
    <section
      className="w-full"
      style={{
        background: "var(--terv-hatter-sotet)",
        color: "var(--terv-szoveg-vilagos)",
      }}
      aria-labelledby="hirlevel-cim"
      data-testid="lablec-hirlevel"
    >
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-10 lg:px-16">
        <div className="flex flex-col gap-2 small:flex-row small:items-baseline small:gap-8">
          {hirlevel.cim ? (
            <h2
              id="hirlevel-cim"
              className={
                a2
                  ? "font-text text-h2"
                  : "txt-xlarge-plus uppercase tracking-wide"
              }
            >
              {hirlevel.cim}
            </h2>
          ) : (
            <h2 id="hirlevel-cim" className="sr-only">
              {t("newsletter.title")}
            </h2>
          )}
          {hirlevel.szoveg ? (
            <p className="txt-medium">{hirlevel.szoveg}</p>
          ) : null}
        </div>
        {allapot?.allapot === "kesz" ? (
          <p role="status" className="txt-medium" data-testid="hirlevel-kesz">
            {t("newsletter.done")}
          </p>
        ) : (
          <form action={kuld} className="flex flex-col gap-3" noValidate>
            <input type="hidden" name="locale" value={locale} />
            <div className="flex flex-col gap-3 small:flex-row">
              <input
                name="name"
                aria-label={t("newsletter.name")}
                placeholder={t("newsletter.name")}
                autoComplete="name"
                required
                maxLength={100}
                defaultValue={beirt?.nev}
                className={MEZO}
                style={{
                  background: "var(--terv-hatter-lap)",
                  color: "var(--terv-szoveg)",
                  borderColor: "var(--terv-keret)",
                }}
              />
              <input
                name="email"
                type="email"
                aria-label={t("newsletter.email")}
                placeholder={t("newsletter.email")}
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
                // A NARANCS (REZ) EGY DOLGOT JELENT: A FO MUVELETET (Picasso, Balazs 08:17): a feliratkozas masodlagos, korvonalas gomb a sotet savon
                className={
                  a2
                    ? "h-[var(--touch)] shrink-0 rounded-[var(--r-btn)] border-[1.5px] border-white bg-transparent px-6 font-text text-button-sm text-white transition-colors duration-[var(--dur-fast)] hover:bg-white hover:text-tk-navy disabled:opacity-60"
                    : "h-11 shrink-0 px-6 txt-small-plus uppercase tracking-wide disabled:opacity-60"
                }
                style={
                  a2
                    ? undefined
                    : {
                        background: "var(--terv-kiemel)",
                        color: "var(--terv-kiemel-szoveg)",
                      }
                }
              >
                {hirlevel.gomb}
              </button>
            </div>
            <label className="erintocel-sor flex items-start gap-2 txt-small">
              <input
                type="checkbox"
                name="consent"
                required
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <Hozzajarulas szoveg={hirlevel.hozzajarulas} t={t} />
            </label>
            {allapot?.allapot === "hiba" ? (
              <p role="alert" className="txt-small" data-testid="hirlevel-hiba">
                {allapot.uzenet}
              </p>
            ) : null}
          </form>
        )}
      </div>
    </section>
  )
}

/** A hozzajarulas szovege, a tajekoztato kifejezese mint link (`hozzajarulasLinkkel`). */
function Hozzajarulas({ szoveg, t }: { szoveg: string; t: Translate }) {
  const link = (felirat: string) => (
    <LocalizedClientLink
      href={jogiOldal("adatkezeles")}
      className="underline"
      data-testid="hirlevel-adatkezeles"
    >
      {felirat}
    </LocalizedClientLink>
  )
  const reszek = hozzajarulasLinkkel(
    szoveg,
    new RegExp(t("newsletter.consentLinkPattern"), "i"),
  )
  return reszek ? (
    <span>
      {reszek.elotte}
      {link(reszek.link)}
      {reszek.utana}
    </span>
  ) : (
    <span>
      {szoveg} {link(t("newsletter.policyLink"))}
    </span>
  )
}
