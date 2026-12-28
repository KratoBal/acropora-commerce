import { boltiNyitva, CEG } from "@lib/ceg"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"

/**
 * A NEGY SZOLGALTATAS-CSEMPE (A v2): a szoveg a szotarbol, a szemelyes atvetel cime es nyitvatartasa a CEG egyetlen forrasabol.
 *
 * THE SHIPPING TILE NAMES ONLY WHAT THE CHECKOUT OFFERS (`modok`, the shop's `offered_modes`): without the Foxpost (or the GLS) its name goes, "to a pickup point and
 * to your home" stands only while both are true, and with no carrier the tile is not drawn. `null` (the shop did not answer): the tile as it is with everything on.
 */
export default function SzolgaltatasSav({
  countryCode,
  modok = null,
}: {
  countryCode: string
  modok?: readonly string[] | null
}) {
  const t = translator(localeOf(countryCode))
  const van = (...m: string[]) => !modok || m.some((x) => modok.includes(x))
  const hazhoz = van("GLS_HOME", "GLS_HEAVY_HOME")
  const glsPont = van("GLS_POINT", "GLS_HEAVY_POINT")
  const foxpost = van("FOXPOST")
  const gls = hazhoz || glsPont
  const szallitas =
    foxpost || gls
      ? ([
          t(
            foxpost && gls
              ? "ujKezdolap.shippingTitle"
              : gls
                ? "ujKezdolap.shippingTitleGls"
                : "ujKezdolap.shippingTitleFoxpost",
          ),
          hazhoz && (glsPont || foxpost) ? t("ujKezdolap.shippingText") : "",
        ] as const)
      : null
  const csempek = [
    [t("ujKezdolap.adviceTitle"), t("ujKezdolap.adviceText")],
    ...(szallitas ? [szallitas] : []),
    [
      t("ujKezdolap.pickupTitle"),
      `${CEG.cim} · ${boltiNyitva(localeOf(countryCode))}`,
    ],
    [t("ujKezdolap.serviceTitle"), t("ujKezdolap.serviceText")],
  ] as const
  return (
    <section
      className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-3 px-4 py-6 small:grid-cols-4 small:px-16"
      data-testid="uj-szolgaltatas-sav"
    >
      {csempek.map(([cim, szoveg]) => (
        <div
          key={cim}
          className="rounded-[4px] border border-a2-line bg-white p-4 text-a2-ink"
        >
          <p className="text-[14px] font-semibold">{cim}</p>
          {szoveg ? (
            <p className="mt-1 text-[13px] leading-5 text-[#5a6773]">
              {szoveg}
            </p>
          ) : null}
        </div>
      ))}
    </section>
  )
}
