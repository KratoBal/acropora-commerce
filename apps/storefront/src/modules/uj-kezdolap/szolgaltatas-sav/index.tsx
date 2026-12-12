import { CEG, CEG_NYITVA } from "@lib/ceg"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"

/** A NEGY SZOLGALTATAS-CSEMPE (A v2): a szoveg a szotarbol, a szemelyes atvetel cime es nyitvatartasa a CEG egyetlen forrasabol. */
export default function SzolgaltatasSav({
  countryCode,
}: {
  countryCode: string
}) {
  const t = translator(localeOf(countryCode))
  const csempek = [
    [t("ujKezdolap.adviceTitle"), t("ujKezdolap.adviceText")],
    [t("ujKezdolap.shippingTitle"), t("ujKezdolap.shippingText")],
    [t("ujKezdolap.pickupTitle"), `${CEG.cim} · ${CEG_NYITVA.join(", ")}`],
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
          className="rounded-[4px] border border-[#dfe5ea] bg-white p-4 text-[#1b2733]"
        >
          <p className="text-[14px] font-semibold">{cim}</p>
          <p className="mt-1 text-[13px] leading-5 text-[#5a6773]">{szoveg}</p>
        </div>
      ))}
    </section>
  )
}
