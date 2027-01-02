"use client"

import { kosarLinkMegnyitas, kosarLinkNezet } from "@lib/data/kosar-link"
import type { Key } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { useTranslateFor } from "@lib/i18n/use-translate"
import { foglaltNevek } from "@lib/util/kosar-foglalas"
import {
  KOSAR_LINK_LEZART,
  kosarLinkMezoKulcs,
  type KosarLinkNezet,
} from "@lib/util/kosar-link"
import { convertToLocale } from "@lib/util/money"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { useRouter } from "next/navigation"
import { FormEvent, useEffect, useState } from "react"

const ft = (osszeg: number) =>
  convertToLocale({ amount: osszeg, currency_code: "huf" })

/**
 * A token az URL töredékében (`#`) jön: azt a böngésző egyik kiszolgálónak sem küldi el, ezért nem kerül naplóba. Emiatt a lap
 * a böngészőben tölt be, nem a szerveren.
 */
export default function KosarLink({ countryCode }: { countryCode: string }) {
  const locale = localeOf(countryCode)
  const t = useTranslateFor(locale)
  const router = useRouter()
  const [token, setToken] = useState("")
  const [nezet, setNezet] = useState<KosarLinkNezet | null>(null)
  const [hiba, setHiba] = useState<Key | null>(null)
  const [beirt, setBeirt] = useState("")
  const [fut, setFut] = useState(false)
  const [foglalt, setFoglalt] = useState<string | null>(null)
  const [masikKosar, setMasikKosar] = useState(false)

  useEffect(() => {
    let el = true
    const olvas = async () => {
      const kapott = window.location.hash.slice(1)
      const valasz = kapott
        ? await kosarLinkNezet(kapott).catch(() => ({
            ok: false as const,
            kulcs: "phoneCart.failed" as const,
          }))
        : { ok: false as const, kulcs: "phoneCart.notFound" as const }
      if (!el) return
      // egy másik link: a régihez beírt adat, üzenet és kérdés nem marad ott
      setBeirt("")
      setFoglalt(null)
      setMasikKosar(false)
      setNezet(null)
      setToken(kapott)
      if (valasz.ok) {
        setNezet(valasz.nezet)
        setHiba(null)
      } else setHiba(valasz.kulcs)
    }
    void olvas()
    // egy újabb link ugyanebben a fülben csak a töredéket cseréli
    window.addEventListener("hashchange", olvas)
    return () => {
      el = false
      window.removeEventListener("hashchange", olvas)
    }
  }, [])

  const tovabb = () => router.push(`/${countryCode}/cart`)

  const megnyit = async (csere: boolean) => {
    setFut(true)
    setHiba(null)
    const valasz = await kosarLinkMegnyitas(token, beirt, csere).catch(() => ({
      ok: false as const,
      kulcs: "phoneCart.failed" as const,
    }))
    setFut(false)
    if (!valasz.ok) {
      setMasikKosar(false)
      setHiba(valasz.kulcs)
      return
    }
    setMasikKosar(valasz.masikKosar)
    if (valasz.masikKosar) return
    // a foglalt darabról a vevő előbb olvas, és ő megy tovább
    if (valasz.foglalt) setFoglalt(valasz.foglalt)
    else tovabb()
  }

  const kuld = (esemeny: FormEvent) => {
    esemeny.preventDefault()
    if (fut || !beirt.trim()) return
    void megnyit(false)
  }

  const lezart = hiba !== null && KOSAR_LINK_LEZART.has(hiba)
  // nincs mit mutatni (lejárt, visszavont, már leadott link): a cím ilyenkor nem ígér kosarat
  const zarva = hiba !== null && (lezart || !nezet)
  // élő link, üres kosár: ott sem ígér kosarat a cím
  const semleges = zarva || nezet?.items.length === 0
  const nevek = foglalt ? foglaltNevek(foglalt) : null

  return (
    <div
      className="content-container flex justify-center py-10 small:py-16"
      data-testid="kosar-link"
    >
      <div className="flex w-full max-w-[640px] flex-col gap-y-6">
        <header className="flex flex-col gap-y-2">
          {!semleges && (
            <p className="text-[11px] font-bold tracking-[0.08em] text-acr-heritage">
              {t("phoneCart.eyebrow")}
            </p>
          )}
          <h1 className="text-[26px] font-semibold text-acr-ink">
            {t(semleges ? "phoneCart.closedTitle" : "phoneCart.title")}
          </h1>
        </header>

        {zarva ? (
          <p className="text-acr-ink" data-testid="kosar-link-lezart">
            {t(hiba)}
          </p>
        ) : !nezet ? (
          <p className="text-acr-slate">{t("phoneCart.loading")}</p>
        ) : !nezet.items.length ? (
          <p className="text-acr-ink" data-testid="kosar-link-ures">
            {t("phoneCart.empty")}
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-y-1 text-[14px] text-acr-ink">
              {nezet.items.map((tetel, sor) => (
                <li key={sor} className="flex justify-between gap-x-4">
                  <span>
                    {tetel.product_title}
                    {/* egyváltozatos terméknél a változat neve maga a terméknév */}
                    {tetel.variant_title &&
                    tetel.variant_title !== tetel.product_title &&
                    tetel.variant_title !== "Default variant"
                      ? ` (${tetel.variant_title})`
                      : ""}{" "}
                    × {tetel.quantity}
                  </span>
                  <span className="whitespace-nowrap">{ft(tetel.total)}</span>
                </li>
              ))}
              <li className="flex justify-between gap-x-4 border-t border-acr-slate/30 pt-1 font-semibold">
                <span>{t("phoneCart.itemsTotal")}</span>
                <span
                  className="whitespace-nowrap"
                  data-testid="kosar-link-osszeg"
                >
                  {ft(nezet.item_total)}
                </span>
              </li>
            </ul>
            <p className="text-[13px] text-acr-slate">
              {t("phoneCart.shippingNote")}{" "}
              {t("phoneCart.validUntil", {
                date: new Intl.DateTimeFormat(
                  locale === "en" ? "en-GB" : "hu-HU",
                  {
                    timeZone: "Europe/Budapest",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  },
                ).format(new Date(nezet.expires_at)),
              })}
            </p>

            {masikKosar ? (
              <div className="flex flex-col gap-y-3" role="alert">
                <p className="text-acr-ink" data-testid="kosar-link-csere">
                  {t("phoneCart.replaceQuestion")}
                </p>
                <Button onClick={() => void megnyit(true)} disabled={fut}>
                  {t("phoneCart.replace")}
                </Button>
                <Button variant="secondary" onClick={tovabb} disabled={fut}>
                  {t("phoneCart.keep")}
                </Button>
              </div>
            ) : foglalt ? (
              <div className="flex flex-col gap-y-3" role="alert">
                <p className="text-acr-ink" data-testid="kosar-link-foglalt">
                  {nevek
                    ? t("phoneCart.held", { names: nevek.join(", ") })
                    : t("phoneCart.heldUnnamed")}
                </p>
                <Button onClick={tovabb}>{t("phoneCart.submit")}</Button>
              </div>
            ) : (
              <form onSubmit={kuld} className="flex flex-col gap-y-3">
                <p className="text-acr-ink">{t("phoneCart.intro")}</p>
                <label className="flex flex-col gap-y-1 text-[14px] text-acr-slate">
                  {t(kosarLinkMezoKulcs(nezet.answers))}
                  <input
                    className="border border-acr-slate/40 bg-transparent px-3 py-2 text-[16px] text-acr-ink"
                    value={beirt}
                    onChange={(e) => setBeirt(e.target.value)}
                    autoComplete="off"
                    inputMode="tel"
                    maxLength={40}
                    required
                    data-testid="kosar-link-mezo"
                  />
                </label>
                {hiba && (
                  <p
                    className="text-[14px] text-acr-ink"
                    role="alert"
                    data-testid="kosar-link-hiba"
                  >
                    {t(hiba)}
                  </p>
                )}
                <Button type="submit" disabled={fut}>
                  {fut ? t("phoneCart.submitting") : t("phoneCart.submit")}
                </Button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  )
}
