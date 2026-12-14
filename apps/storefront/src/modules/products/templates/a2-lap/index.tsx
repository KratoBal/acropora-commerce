import type { ReactNode } from "react"

import { knownText } from "@lib/i18n/dictionary"
import { DEFAULT_LOCALE, type Locale } from "@lib/i18n/locale"
import KeszletJelzo from "./keszlet-jelzo"
import {
  RAGADOS_SAV_KULCS,
  uresTartalom,
} from "@modules/products/components/lap-vaz"

/**
 * A v2 PRODUCT PAGE LAYOUT (card e9517f61, round 3): the A mockup's top card (`irany-A/termek.html`, `.pd`): ONE white card that holds the photo on the left and the buying column on the right, then the description card,
 * the related rows and the sticky bar. It takes the SAME content slots the frame (`LapVaz`) takes, built by the same `vazTartalom`, so every behaviour behind them (price, options, quantity, the three availability
 * states, the unique-piece hold, the order sentence, the bar's action) stays the existing code's: this component only lays the slots out and never decides a price, a stock state or a label.
 *
 * What it adds on its own is limited to what has a source today: the layout, the titles of the sections (translated through the frame's own `frameText` table) and the A colours. It does NOT show the mockup's
 * "Ma 14:00-ig rendelve holnap nálad", the loyalty line or the shipping fees and free-shipping thresholds: the first two have no source yet, and the fees come from the cart's shipping options (`/store/shipping-options`
 * needs a cart id), which a cached product page cannot read.
 *
 * The light world is the page's default (`:root`): this layout never sets `data-vilag` (the frame is its only setter, guarded by `vilag-jelolo.spec.ts`), so a livestock product renders light here too.
 *
 * The buy button's colour is the frame's `--terv-kiemel` token, set here to the A orange for this subtree only, so the old `/termek/` pages keep theirs.
 */
export const A2_NARANCS = "#e8672a"

type Props = {
  tartalom: Record<string, ReactNode>
  morzsa?: ReactNode
  /** The shipping lines (card eedb3e4e); between the availability box and the ask-us box. */
  szallitas?: ReactNode
  /**
   * The ribbon over the photo of a WYSIWYG piece ("Ezt a példányt kapod"): a unique live piece, whose photo IS the piece. The caller decides (it knows the product); missing: no ribbon.
   */
  szalag?: ReactNode
  locale?: Locale
}

const CIM: Record<string, string> = {
  kiegeszitok: "Ami még kellhet hozzá",
  hasonlo: "Hasonló termékek",
}

function Szakasz({
  kulcs,
  locale,
  children,
}: {
  kulcs: string
  locale: Locale
  children: ReactNode
}) {
  if (uresTartalom(children)) return null
  const cim = CIM[kulcs]
  return (
    <section
      className="mt-6"
      data-a2-szakasz={kulcs}
      data-testid={`a2-szakasz-${kulcs}`}
    >
      {cim ? (
        <h2 className="mb-3 text-[20px] font-semibold text-a2-ink-strong">
          {knownText(locale, "frameText", cim) ?? cim}
        </h2>
      ) : null}
      {children}
    </section>
  )
}

export default function A2Lap({
  tartalom,
  morzsa,
  szallitas,
  szalag,
  locale = DEFAULT_LOCALE,
}: Props) {
  const sav = tartalom[RAGADOS_SAV_KULCS]
  return (
    <div
      className="mx-auto w-full max-w-[1352px] px-4 pb-8 font-acr-sans text-a2-ink-strong lg:px-6"
      style={
        {
          "--terv-kiemel": A2_NARANCS,
          "--terv-hatter": "#ffffff",
        } as React.CSSProperties
      }
      data-testid="a2-lap"
    >
      {morzsa ? (
        <div className="py-3 text-[12px]" data-testid="a2-morzsa">
          {morzsa}
        </div>
      ) : null}
      <section
        className="grid gap-6 rounded-[8px] bg-white p-4 lg:grid-cols-2 lg:gap-7 lg:p-6"
        data-testid="a2-felso"
      >
        <div
          className="min-w-0 [&>div]:min-w-0 [&>div>div]:min-w-0"
          data-testid="a2-foto"
        >
          {szalag ? (
            <div className="relative">
              {tartalom.foto}
              <span
                className="pointer-events-none absolute right-3 top-3 z-10 rounded-[3px] bg-a2-navy px-[10px] py-[5px] text-[12px] font-semibold text-white"
                data-testid="a2-wysiwyg-szalag"
              >
                {szalag}
              </span>
            </div>
          ) : (
            tartalom.foto
          )}
        </div>
        <div
          className="flex min-w-0 flex-col gap-4 [&_h1]:text-[26px] [&_h1]:leading-[1.2] lg:[&_h1]:text-[26px]"
          data-testid="a2-info"
        >
          {tartalom.cimsor}
          {tartalom.ar}
          <KeszletJelzo />
          {tartalom.valaszto}
          {tartalom.mennyiseg}
          {tartalom.elerhetoseg}
          {szallitas}
          {uresTartalom(tartalom.kerdezd) ? null : (
            <div data-testid="a2-kerdezd">
              <h2 className="mb-1 text-[15px] font-semibold">
                {knownText(locale, "frameText", "Kérdezd minket") ??
                  "Kérdezd minket"}
              </h2>
              {tartalom.kerdezd}
            </div>
          )}
        </div>
      </section>
      {uresTartalom(tartalom.fulek) ? null : (
        <section
          className="mt-4 rounded-[8px] bg-white p-4 lg:p-6 [&_table]:!h-auto [&_table]:!w-full [&_td:first-child]:!w-[24%] [&_td]:!h-auto [&_tr]:!h-auto"
          data-testid="a2-leiras"
        >
          {tartalom.fulek}
        </section>
      )}
      <Szakasz kulcs="kiegeszitok" locale={locale}>
        {tartalom.kiegeszitok}
      </Szakasz>
      <Szakasz kulcs="hasonlo" locale={locale}>
        {tartalom.hasonlo}
      </Szakasz>
      {uresTartalom(sav) ? null : (
        <div
          className="-mx-4 mt-6 max-lg:sticky max-lg:bottom-0 lg:-mx-6"
          data-testid="a2-ragados-sav"
        >
          {sav}
        </div>
      )}
    </div>
  )
}
