import { type Key } from "@lib/i18n/dictionary"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { KARTYA } from "@modules/common/megjelenes"

/**
 * AZ ÜRES KOSÁR NEM HIBAÁLLAPOT, HANEM KIINDULÓPONT. A terv három ajánlót
 * mutat, mert az üres kosár az a pillanat, amikor a vevő nem tudja, hol
 * kezdje. A szövegek szótár-kulcsok; a hivatkozás egyelőre mind a bolt.
 */
const AJANLOK: readonly { cim: Key; leiras: Key; href: string }[] = [
  {
    cim: "cartPage.emptyOfferWysiwyg",
    leiras: "cartPage.emptyOfferWysiwygText",
    href: "/store",
  },
  {
    cim: "cartPage.emptyOfferTech",
    leiras: "cartPage.emptyOfferTechText",
    href: "/store",
  },
  {
    cim: "cartPage.emptyOfferConsumables",
    leiras: "cartPage.emptyOfferConsumablesText",
    href: "/store",
  },
]

const EmptyCartMessage = async ({ countryCode }: { countryCode: string }) => {
  const t = await vevoiForditas(localeOf(countryCode))

  return (
    <div
      className="flex flex-col items-start gap-8 py-8 small:py-12"
      data-testid="empty-cart-message"
    >
      <div className="flex max-w-[36rem] flex-col gap-3">
        <span className="text-label text-tk-muted">
          {t("cartPage.emptyLabel")}
        </span>
        <h1 className="text-h1 text-tk-ink">{t("cartPage.emptyHeading")}</h1>
        <p className="text-body text-tk-muted">{t("cartPage.emptyLead")}</p>
      </div>

      <div className="grid w-full grid-cols-1 gap-4 small:grid-cols-3">
        {AJANLOK.map((ajanlo) => (
          <LocalizedClientLink
            key={ajanlo.cim}
            href={ajanlo.href}
            className={`flex h-full flex-col gap-2 ${KARTYA} p-5 transition-shadow duration-[var(--dur-base)] hover:shadow-[var(--sh-hover)]`}
            data-testid="empty-cart-ajanlo"
          >
            <span className="text-h3 text-tk-ink">{t(ajanlo.cim)}</span>
            <span className="text-body text-tk-muted">{t(ajanlo.leiras)}</span>
            <span
              className="mt-auto pt-2 text-body text-tk-ink"
              aria-hidden="true"
            >
              {t("cartPage.emptyOfferCta")}
            </span>
          </LocalizedClientLink>
        ))}
      </div>

      {/* Az akváriumot kezdőknek: a telefonszám a bolté, nem fordítandó. */}
      <div className={`w-full ${KARTYA} p-5`}>
        <p className="text-h3 text-tk-ink">{t("cartPage.emptyStartTitle")}</p>
        <p className="text-body text-tk-muted">
          {t("cartPage.emptyStartText")}{" "}
          <a href="tel:+36202676801" className="underline">
            +36 20 267 6801
          </a>
        </p>
      </div>
    </div>
  )
}

export default EmptyCartMessage
