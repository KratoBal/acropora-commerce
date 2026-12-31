import { linkOsszegzes } from "@lib/data/rendeles-fizetese"
import type { Translate } from "@lib/i18n/dictionary"
import { localeOf, type Locale } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { levonasSorok, sorAr } from "@lib/util/levonas-sorok"
import { convertToLocale } from "@lib/util/money"
import {
  LINK_ALLAPOT_SZOVEG,
  LINK_TUL_SOK,
  LINK_TUL_SOK_PROBALKOZAS,
  type LinkOsszegzes,
} from "@lib/util/rendeles-fizetese"
import LinkFizetes from "@modules/rendeles-fizetese/components/link-fizetes"
import { Metadata } from "next"
import { notFound } from "next/navigation"

type Props = { params: Promise<{ countryCode: string; token: string }> }

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { countryCode } = await props.params
  return {
    // a vevo nyelven, az OS-ben atirhato (kartya 7bfca4eb)
    title: (await vevoiForditas(localeOf(countryCode)))(
      "guestOrder.payLink.pageTitle",
    ),
    // a link a vevo levelebol jon: ne keruljon keresobe
    robots: { index: false, follow: false },
  }
}

const ft = (osszeg: number) =>
  convertToLocale({ amount: osszeg, currency_code: "huf" })

const hatarnap = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "hu-HU", {
    timeZone: "Europe/Budapest",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(iso))

/**
 * „RENDELÉS FIZETÉSE” (a lejaro zarolas terve, 2.2; Balazs „1”-e a link
 * celjara): fent a rendeles szama, tetelei es a fizetendo osszeg, alatta
 * ugyanaz a fizetesi resz, mint a penztarban. Lejart, kifizetett vagy
 * lecserelt linknel a lap ezt mondja ki, a vevo teendojevel.
 */
export default async function RendelesFizetesePage(props: Props) {
  const { countryCode, token } = await props.params
  const osszegzes = await linkOsszegzes(token)
  if (!osszegzes) return notFound()
  const locale = localeOf(countryCode)
  const t = await vevoiForditas(locale)
  // B56: a háttér próbálkozás-korlátja (429): a vevő a saját mondatát kapja, nem általános hibát
  if (osszegzes === LINK_TUL_SOK)
    return (
      <div
        className="content-container flex justify-center py-10 small:py-16"
        data-testid="rendeles-fizetese-tul-sok"
      >
        <p className="max-w-[640px] text-acr-ink">
          {t(LINK_TUL_SOK_PROBALKOZAS)}
        </p>
      </div>
    )

  return (
    <div
      className="content-container flex justify-center py-10 small:py-16"
      data-testid="rendeles-fizetese"
    >
      <div className="flex w-full max-w-[640px] flex-col gap-y-8">
        <Fejlec osszegzes={osszegzes} t={t} locale={locale} />
        <Rendelesek osszegzes={osszegzes} t={t} />
        {osszegzes.state === "open" ? (
          <section className="flex flex-col gap-y-4">
            <h2 className="text-[18px] font-semibold text-acr-ink">
              {t("guestOrder.payLink.paymentHeading")}
            </h2>
            {osszegzes.card_below_minimum ? (
              <p
                className="text-[14px] text-acr-slate"
                data-testid="link-minimum-alatt"
              >
                {t("guestOrder.payLink.belowMinimum")}
              </p>
            ) : (
              <LinkFizetes
                token={token}
                osszeg={osszegzes.amount}
                countryCode={countryCode}
              />
            )}
          </section>
        ) : null}
      </div>
    </div>
  )
}

function Fejlec({
  osszegzes,
  t,
  locale,
}: {
  osszegzes: LinkOsszegzes
  t: Translate
  locale: Locale
}) {
  const szamok = osszegzes.orders
    .map((rendeles) => `#${rendeles.display_id}`)
    .join(t("guestOrder.payLink.ordersJoin"))
  if (osszegzes.state !== "open") {
    const { cim, szoveg } = LINK_ALLAPOT_SZOVEG[osszegzes.state]
    return (
      <header
        className="flex flex-col gap-y-2"
        data-testid={`link-allapot-${osszegzes.state}`}
      >
        <p className="text-[11px] font-bold tracking-[0.08em] text-acr-heritage">
          {t("guestOrder.payLink.eyebrow")}
        </p>
        <h1 className="text-[26px] font-semibold text-acr-ink">{t(cim)}</h1>
        {szamok && (
          <p className="text-acr-slate">
            {t("guestOrder.payLink.orders", { numbers: szamok })}
          </p>
        )}
        <p className="text-acr-ink">{t(szoveg)}</p>
      </header>
    )
  }
  return (
    <header className="flex flex-col gap-y-2">
      <p className="text-[11px] font-bold tracking-[0.08em] text-acr-heritage">
        {t("guestOrder.payLink.eyebrow")}
      </p>
      <h1 className="text-[26px] font-semibold text-acr-ink">
        {t("guestOrder.payLink.openTitle")}
      </h1>
      <p className="text-acr-slate">
        {t("guestOrder.payLink.orders", { numbers: szamok })}
      </p>
      <div className="mt-2 border border-acr-heritage bg-[color-mix(in_srgb,var(--acr-color-heritage)_8%,transparent)] px-4 py-3">
        <p className="text-[11px] font-bold tracking-[0.08em] text-acr-heritage">
          {t("guestOrder.payLink.amountLabel")}
        </p>
        <p
          className="mt-1 text-[22px] font-bold text-acr-ink"
          data-testid="link-osszeg"
        >
          {ft(osszegzes.amount)}
        </p>
      </div>
      <p className="text-[13px] text-acr-slate">
        {t("guestOrder.payLink.validUntil", {
          date: hatarnap(osszegzes.expires_at, locale),
        })}
      </p>
    </header>
  )
}

function Rendelesek({
  osszegzes,
  t,
}: {
  osszegzes: LinkOsszegzes
  t: Translate
}) {
  return (
    <section className="flex flex-col gap-y-6">
      {osszegzes.orders.map((rendeles, index) => (
        <div
          key={String(rendeles.display_id)}
          className="flex flex-col gap-y-2"
        >
          <h2 className="text-[16px] font-semibold text-acr-ink">
            {t(
              index === 0
                ? "guestOrder.payLink.firstOrder"
                : "guestOrder.payLink.pickupOrder",
              { number: rendeles.display_id },
            )}
          </h2>
          <ul className="flex flex-col gap-y-1 text-[14px] text-acr-ink">
            {rendeles.items.map((tetel, sor) => (
              <li key={sor} className="flex justify-between gap-x-4">
                <span>
                  {tetel.title} × {tetel.quantity}
                </span>
                <span className="whitespace-nowrap">
                  {ft(
                    sorAr(rendeles.discount, tetel.total, tetel.original_total),
                  )}
                </span>
              </li>
            ))}
            {rendeles.shipping.map((mod, sor) => (
              <li
                key={`sz${sor}`}
                className="flex justify-between gap-x-4 text-acr-slate"
              >
                <span>{t("guestOrder.shippingLine", { name: mod.name })}</span>
                <span className="whitespace-nowrap">
                  {ft(
                    sorAr(rendeles.discount, mod.amount, mod.original_amount),
                  )}
                </span>
              </li>
            ))}
            {levonasSorok(rendeles, t).map((sor) => (
              <li
                key={sor.cimke}
                className="flex justify-between gap-x-4 text-acr-slate"
                data-testid="fizetes-levonas"
              >
                <span>{sor.cimke}</span>
                <span className="whitespace-nowrap">{ft(sor.osszeg)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-x-4 border-t border-acr-slate/30 pt-1 font-semibold">
              <span>{t("guestOrder.totalLine")}</span>
              <span className="whitespace-nowrap">{ft(rendeles.total)}</span>
            </li>
          </ul>
        </div>
      ))}
    </section>
  )
}
