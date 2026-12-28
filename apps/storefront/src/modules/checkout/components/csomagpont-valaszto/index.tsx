"use client"

import { useState } from "react"

import type { Translate } from "@lib/i18n/dictionary"
import { useTranslate } from "@lib/i18n/use-translate"

import { searchFoxpostPickupPoints } from "@lib/data/csomagpont"
import {
  type CsomagpontKereses,
  type FoxpostCsomagpont,
  foxpostPontReszletek,
  foxpostPontTipus,
} from "@lib/util/csomagpont"
import { useA2 } from "@modules/common/a2-context"
import { A2Button as Button } from "@modules/common/components/a2-button"

/** A tartalék lista állapot-szövegei (kezdő segítség, nincs találat, betöltési hiba), a lap nyelvén. */
export const listaSzovegek = (t: Translate, szolgaltato: string) => ({
  ures: t("checkoutShipping.listEmpty"),
  nincs: t("checkoutShipping.listNone"),
  hiba: t("checkoutShipping.listFailed", { provider: szolgaltato }),
})

/**
 * A FOXPOST-CSOMAGPONT VALASZTO (P4, a mai penztar-lepesben, atrajzolas nelkul).
 *
 * A Foxpost-mod csomagpont nelkul nem allithato be (a hatter elutasitja), ezert
 * a mod kivalasztasa ezt nyitja meg: iranyitoszam vagy varos, talalati lista, es
 * a valasztott pont a szallitasi mod adataba kerul (`foxpostSzallitasiAdat`).
 * A hatter a pont nevet es cimet a sajat listajabol irja a modra.
 */
export default function CsomagpontValaszto({
  kivalasztott,
  onValaszt,
  szolgaltato = "Foxpost",
  kereso = (kereses: string) => searchFoxpostPickupPoints(kereses),
  szovegek,
  keresoCimke,
}: {
  /**
   * Sajat allapot-szovegek (a FOXPOST tartalek listaja, Figma 486:346): a
   * kezdo segitseg, a talalat nelkuli es a betoltesi hiba mondata. Hibanal
   * ilyenkor "Újra" gomb is van. Nelkule a regi (GLS) mondatok maradnak.
   */
  szovegek?: { ures: string; nincs: string; hiba: string }
  /** A futarszolgalat neve a mondatokban ("Foxpost", "GLS"). */
  szolgaltato?: string
  /** A kereses: a Foxpost es a GLS ugyanabban az alakban valaszol. */
  kereso?: (kereses: string) => Promise<CsomagpontKereses>
  /** A kereso mezo felirata (a GLS-nel a pont neve is kereshato). */
  keresoCimke?: string
  /** A kosarban mar allo pont, ha van. */
  kivalasztott?: { name?: string; address?: string } | null
  onValaszt: (pont: FoxpostCsomagpont) => void | Promise<void>
}) {
  const t = useTranslate()
  const a2 = useA2()
  const [kereses, setKereses] = useState("")
  const [eredmeny, setEredmeny] = useState<CsomagpontKereses | null>(null)
  const [betolt, setBetolt] = useState(false)

  const futtat = async () => {
    if (!kereses.trim()) return
    setBetolt(true)
    setEredmeny(await kereso(kereses))
    setBetolt(false)
  }
  const keres = async (esemeny: React.FormEvent) => {
    esemeny.preventDefault()
    await futtat()
  }

  return (
    <div
      // a Medusa UI `txt-*` osztalyai az Inter betut irjak elo, amit a bolt nem tolt be: itt a bolt betuje all
      className="flex flex-col gap-3 pb-8 font-acr-sans [&_.txt-medium]:font-acr-sans [&_.txt-small]:font-acr-sans"
      data-testid="csomagpont-valaszto"
    >
      {kivalasztott?.name && a2 ? (
        // A v2 (Picasso 73083): a kivalasztott pont allapota lathato: tinta keret + "Kiválasztva" tabletta, alatta a pont neve es cime
        <div
          className="rounded-[var(--r-btn)] border-2 border-tk-ink px-4 py-3"
          data-testid="csomagpont-kivalasztott"
        >
          <span
            className="inline-block rounded-[var(--r-pill)] bg-tk-ink px-2.5 py-0.5 font-text text-label text-white"
            data-testid="csomagpont-kivalasztva-cimke"
          >
            {t("checkoutPayment.selected")}
          </span>
          <p className="mt-1 font-text text-body font-semibold text-tk-ink">
            {kivalasztott.name}
          </p>
          {kivalasztott.address ? (
            <p className="font-text text-body text-tk-muted">
              {kivalasztott.address}
            </p>
          ) : null}
        </div>
      ) : kivalasztott?.name ? (
        <p
          className="txt-medium text-ui-fg-base"
          data-testid="csomagpont-kivalasztott"
        >
          {t("checkoutShipping.pickedPoint", { name: kivalasztott.name })}
          {kivalasztott.address ? `, ${kivalasztott.address}` : ""}
        </p>
      ) : (
        <p className="txt-medium text-ui-fg-muted">
          {szovegek?.ures ??
            t("checkoutShipping.chooseHint", { provider: szolgaltato })}
        </p>
      )}
      <form onSubmit={keres} className="flex gap-2" role="search">
        <label className="flex flex-1 flex-col gap-1 txt-small text-ui-fg-subtle">
          {keresoCimke ?? t("checkoutShipping.searchLabel")}
          <input
            name="csomagpont_kereses"
            value={kereses}
            onChange={(e) => setKereses(e.target.value)}
            className={
              a2
                ? "h-[var(--touch)] rounded-[var(--r-btn)] border border-tk-field bg-tk-surface px-3 font-text text-body text-tk-ink outline-none hover:border-tk-field-hover focus-visible:border-tk-focus focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:[outline-color:var(--focus)]"
                : "h-10 border border-ui-border-base px-3 txt-medium text-ui-fg-base"
            }
            data-testid="csomagpont-kereses"
          />
        </label>
        <Button
          type="submit"
          variant="secondary"
          className={a2 ? "self-end" : "h-10 self-end"}
          isLoading={betolt}
          data-testid="csomagpont-kereses-gomb"
        >
          {t("checkoutShipping.search")}
        </Button>
      </form>
      {eredmeny && !eredmeny.elerheto ? (
        <p
          className="txt-medium text-ui-fg-base"
          data-testid="csomagpont-nem-elerheto"
        >
          {eredmeny.tulSok
            ? t("checkoutShipping.tooManySearches")
            : (szovegek?.hiba ??
              t("checkoutShipping.unavailable", { provider: szolgaltato }))}
          {szovegek ? (
            <button
              type="button"
              onClick={() => void futtat()}
              className="ml-2 text-acr-heritage underline underline-offset-2"
              data-testid="csomagpont-ujra"
            >
              {t("checkoutShipping.retry")}
            </button>
          ) : null}
        </p>
      ) : null}
      {eredmeny?.elerheto && eredmeny.pontok.length === 0 ? (
        <p
          className="txt-medium text-ui-fg-base"
          data-testid="csomagpont-nincs"
        >
          {szovegek?.nincs ?? t("checkoutShipping.noResult")}
        </p>
      ) : null}
      {eredmeny?.elerheto && eredmeny.pontok.length > 0 ? (
        <ul className="flex flex-col gap-2" data-testid="csomagpont-lista">
          {eredmeny.pontok.map((pont) => {
            const tipusCimke = pont.variant ? (
              <span
                className={
                  a2
                    ? "shrink-0 font-text text-label text-tk-muted"
                    : "block text-[11px] font-semibold uppercase tracking-[0.06em] text-acr-slate"
                }
                data-testid="csomagpont-tipus"
              >
                {szolgaltato === "FOXPOST"
                  ? foxpostPontTipus(pont.variant, t)
                  : pont.variant}
              </span>
            ) : null
            return (
              <li key={pont.id}>
                <button
                  type="button"
                  onClick={() => onValaszt(pont)}
                  // az uzemen kivuli GLS-pont latszik, de nem valaszthato (a prompt 6. pontja)
                  disabled={pont.nem_valaszthato}
                  aria-disabled={pont.nem_valaszthato || undefined}
                  className={
                    a2
                      ? pont.nem_valaszthato
                        ? "w-full cursor-not-allowed rounded-[var(--r-btn)] border border-tk-line bg-tk-bg px-4 py-3 text-left"
                        : "w-full rounded-[var(--r-btn)] border border-tk-field px-4 py-3 text-left outline-none hover:border-tk-field-hover focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:[outline-color:var(--focus)]"
                      : pont.nem_valaszthato
                        ? "w-full cursor-not-allowed border border-ui-border-base bg-acr-mist/40 px-4 py-3 text-left opacity-60"
                        : "w-full border border-ui-border-base px-4 py-3 text-left hover:shadow-borders-interactive-with-active"
                  }
                  data-testid="csomagpont"
                >
                  <span className="flex items-start gap-3">
                    {pont.tipus_logo ? (
                      // a GLS hivatalos logoja a pont fajtajahoz, helyi kepkent
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pont.tipus_logo}
                        alt={pont.variant ?? ""}
                        className="mt-1 h-[14px] w-auto shrink-0"
                        data-testid="csomagpont-tipus-logo"
                      />
                    ) : null}
                    {pont.icon_url ? (
                      // A Foxpost sajat tipus-ikonja (iconUrl), a hatter csak a
                      // cdn.foxpost.hu cimet engedi at; next/image itt nem kell.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pont.icon_url}
                        alt=""
                        width={28}
                        height={28}
                        className="mt-0.5 h-7 w-7 shrink-0 object-contain"
                        data-testid="csomagpont-ikon"
                      />
                    ) : null}
                    <span className={a2 ? "min-w-0 flex-1" : "min-w-0"}>
                      {/*
                      A v2 (Picasso 73083): a NEV elol (15/600), alatta a cim; a pont tipusa kis cimke a sor jobb felso sarkaban: aki pontot keres, nevet vagy cimet keres, a tipus masodlagos.
                    */}
                      {a2 ? (
                        <span className="flex items-start justify-between gap-3">
                          <span className="block font-text text-body font-semibold text-tk-ink">
                            {pont.name}
                          </span>
                          {tipusCimke}
                        </span>
                      ) : (
                        <>
                          {tipusCimke}
                          <span className="block txt-medium-plus text-ui-fg-base">
                            {pont.name}
                          </span>
                        </>
                      )}
                      <span
                        className={
                          a2
                            ? "block font-text text-body text-tk-muted"
                            : "block txt-small text-ui-fg-subtle"
                        }
                      >
                        {pont.address}
                      </span>
                      {(pont.reszletek ?? foxpostPontReszletek(pont, t)) ? (
                        <span
                          className={
                            a2
                              ? "block font-text text-small text-tk-muted"
                              : "block txt-small text-ui-fg-subtle"
                          }
                          data-testid="csomagpont-reszletek"
                        >
                          {pont.reszletek ?? foxpostPontReszletek(pont, t)}
                        </span>
                      ) : null}
                      {pont.figyelmeztetes ? (
                        <span
                          className={
                            a2
                              ? "mt-1 block font-text text-small font-semibold text-tk-ink"
                              : pont.nem_valaszthato
                                ? "mt-1 block txt-small text-ui-fg-base"
                                : "mt-1 block txt-small text-acr-heritage"
                          }
                          data-testid="csomagpont-figyelmeztetes"
                        >
                          {pont.figyelmeztetes}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
                {pont.findme ? (
                  <details className="px-4 pb-2 txt-small text-ui-fg-subtle">
                    <summary className="cursor-pointer">
                      {t("checkoutShipping.whereToFind")}
                    </summary>
                    <p
                      className="whitespace-pre-line"
                      data-testid="csomagpont-findme"
                    >
                      {pont.findme}
                    </p>
                  </details>
                ) : null}
              </li>
            )
          })}
        </ul>
      ) : null}
      {eredmeny?.elerheto && eredmeny.talalat > eredmeny.pontok.length ? (
        <p className="txt-small text-ui-fg-muted" data-testid="csomagpont-tobb">
          {t("checkoutShipping.moreResults", {
            count: eredmeny.talalat,
            shown: eredmeny.pontok.length,
          })}
        </p>
      ) : null}
    </div>
  )
}
