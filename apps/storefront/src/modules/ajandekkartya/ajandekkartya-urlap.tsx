"use client"

import { ajandekkartyaKosarba } from "@lib/data/cart"
import type { Key } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { useTranslateFor } from "@lib/i18n/use-translate"
import type { KirakatDizajn } from "@lib/util/ajandekkartya-dizajn"
import {
  AJANDEKKARTYA_CIMLETEK,
  AJANDEKKARTYA_KITOL_MAX,
  AJANDEKKARTYA_SZOVEG_MAX,
  budapestiIdopontIso,
} from "@lib/util/ajandekkartya-vasarlas"
import { convertToLocale } from "@lib/util/money"
import { clx } from "@modules/common/components/ui"
import {
  PenztarGomb,
  PenztarMezo,
} from "@modules/checkout/components/penztar-mezo"
import { useParams } from "next/navigation"
import { useId, useState, useTransition } from "react"

const CIM =
  "text-[22px] font-normal leading-[28px] text-acr-ink small:text-[26px] small:leading-[32px]"
const KICSI =
  "text-[12px] font-medium uppercase leading-[16px] tracking-[1.8px] text-acr-slate"

/**
 * AZ AJÁNDÉKKÁRTYA ŰRLAPJA (fc2b3d19, S4): dizájn, összeg (címlet vagy más), üzenet, Kitől, címzett vagy magamnak, mikor; mellette az
 * élő előnézet. A beküldés a webshopé (S1 végpontja, `ajandekkartyaKosarba`): az ellenőrzést ő végzi, a válasza kódját itt a vevő
 * nyelvén mondjuk el. A böngésző csak azt szól előre, amit biztosan tud: a hosszakat a mező maga korlátozza. A dizájnokat a lap adja
 * (`kirakatDizajnok`: az OS listája, vagy a próbakártyák); a képes dizájn a képét, a kép nélküli a színes lapját mutatja.
 */
export default function AjandekkartyaUrlap({
  dizajnok,
}: {
  dizajnok: readonly KirakatDizajn[]
}) {
  const { countryCode } = useParams() as { countryCode: string }
  const t = useTranslateFor(localeOf(countryCode))
  const [dizajn, setDizajn] = useState<string>(dizajnok[0]?.id ?? "")
  const [cimlet, setCimlet] = useState<number | null>(AJANDEKKARTYA_CIMLETEK[1])
  const [masOsszeg, setMasOsszeg] = useState("")
  const [uzenet, setUzenet] = useState("")
  const [kitol, setKitol] = useState("")
  const [cimzett, setCimzett] = useState("")
  const [magamnak, setMagamnak] = useState(false)
  const [kesobb, setKesobb] = useState(false)
  const [nap, setNap] = useState("")
  const [ido, setIdo] = useState("08:00")
  const [hiba, setHiba] = useState<Key | null>(null)
  const [folyik, inditas] = useTransition()
  const uzenetId = useId()

  const osszeg =
    cimlet ?? (/^\d+$/.test(masOsszeg.trim()) ? Number(masOsszeg.trim()) : null)
  const valasztottDizajn = dizajnok.find((d) => d.id === dizajn) ?? dizajnok[0]

  const bekuld = (e: React.FormEvent) => {
    e.preventDefault()
    setHiba(null)
    if (osszeg === null) return setHiba("giftCardPage.errorAmount")
    const sendAt = kesobb ? budapestiIdopontIso(nap, ido) : null
    if (kesobb && !sendAt) return setHiba("giftCardPage.errorSendAt")
    inditas(async () => {
      const eredmeny = await ajandekkartyaKosarba(countryCode, {
        design_id: dizajn,
        amount: osszeg,
        message: uzenet,
        from_name: kitol,
        recipient_email: magamnak ? null : cimzett.trim(),
        to_self: magamnak,
        send_at: sendAt,
      })
      // a siker a penztarra visz (redirect); ide csak a hiba er vissza
      if (eredmeny && !eredmeny.ok) setHiba(eredmeny.kod)
    })
  }

  return (
    <form
      onSubmit={bekuld}
      className="grid grid-cols-1 gap-y-8 small:grid-cols-[minmax(0,1fr)_420px] small:items-start small:gap-x-[44px]"
      data-testid="ajandekkartya-urlap"
    >
      <div className="flex flex-col gap-y-8">
        <fieldset className="flex flex-col gap-3">
          <legend className={CIM + " pb-3"}>
            {t("giftCardPage.designHeading")}
          </legend>
          <div className="grid grid-cols-3 gap-3">
            {dizajnok.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDizajn(d.id)}
                aria-pressed={dizajn === d.id}
                className={clx(
                  "flex flex-col gap-2 border p-2 text-left",
                  dizajn === d.id ? "border-acr-ink" : "border-acr-line",
                )}
                data-testid={`dizajn-${d.id}`}
              >
                {d.kep ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={d.kep}
                    alt=""
                    loading="lazy"
                    className="block aspect-[16/10] w-full object-cover"
                    data-testid={`dizajn-${d.id}-kep`}
                  />
                ) : (
                  <span
                    className="block aspect-[16/10] w-full"
                    style={{ background: d.hatter }}
                    aria-hidden="true"
                  />
                )}
                <span className="text-[14px] text-acr-ink">{d.nev}</span>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className={CIM + " pb-3"}>
            {t("giftCardPage.amountHeading")}
          </legend>
          <div className="flex flex-wrap gap-3">
            {AJANDEKKARTYA_CIMLETEK.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCimlet(c)}
                aria-pressed={cimlet === c}
                className={clx(
                  "h-11 border px-4 text-[14px]",
                  cimlet === c
                    ? "border-acr-ink bg-acr-ink text-acr-white"
                    : "border-acr-line text-acr-ink",
                )}
                data-testid={`cimlet-${c}`}
              >
                {convertToLocale({ amount: c, currency_code: "huf" })}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCimlet(null)}
              aria-pressed={cimlet === null}
              className={clx(
                "h-11 border px-4 text-[14px]",
                cimlet === null
                  ? "border-acr-ink bg-acr-ink text-acr-white"
                  : "border-acr-line text-acr-ink",
              )}
              data-testid="cimlet-mas"
            >
              {t("giftCardPage.amountCustom")}
            </button>
          </div>
          {cimlet === null ? (
            <PenztarMezo
              label={t("giftCardPage.amountCustomLabel")}
              name="amount"
              inputMode="numeric"
              value={masOsszeg}
              onChange={(e) => setMasOsszeg(e.target.value)}
              required
              data-testid="mas-osszeg"
            />
          ) : null}
        </fieldset>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={uzenetId} className={KICSI}>
            {t("giftCardPage.messageLabel")}
          </label>
          <textarea
            id={uzenetId}
            name="message"
            rows={4}
            maxLength={AJANDEKKARTYA_SZOVEG_MAX}
            value={uzenet}
            onChange={(e) => setUzenet(e.target.value)}
            className="w-full border border-acr-line bg-acr-white p-3 text-[14px] leading-[22px] text-acr-ink outline-none focus:border-acr-ink"
            data-testid="uzenet"
          />
          <span
            className="self-end text-[12px] text-acr-slate"
            data-testid="uzenet-szamlalo"
          >
            {/* szam, nem szoveg: nyelvtol fuggetlen */}
            {`${Array.from(uzenet).length}/${AJANDEKKARTYA_SZOVEG_MAX}`}
          </span>
        </div>

        <PenztarMezo
          label={t("giftCardPage.fromLabel")}
          name="from_name"
          maxLength={AJANDEKKARTYA_KITOL_MAX}
          value={kitol}
          onChange={(e) => setKitol(e.target.value)}
          data-testid="kitol"
        />

        <fieldset className="flex flex-col gap-3">
          <legend className={CIM + " pb-3"}>
            {t("giftCardPage.recipientHeading")}
          </legend>
          <label className="flex items-center gap-3 text-[14px] text-acr-ink">
            <input
              type="checkbox"
              checked={magamnak}
              onChange={() => setMagamnak((v) => !v)}
              className="h-[18px] w-[18px] accent-[var(--acr-color-navy)]"
              data-testid="magamnak"
            />
            {t("giftCardPage.toSelfLabel")}
          </label>
          {magamnak ? null : (
            <PenztarMezo
              label={t("giftCardPage.recipientEmailLabel")}
              name="recipient_email"
              type="email"
              autoComplete="off"
              value={cimzett}
              onChange={(e) => setCimzett(e.target.value)}
              required
              data-testid="cimzett"
            />
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-3">
          <legend className={CIM + " pb-3"}>
            {t("giftCardPage.whenHeading")}
          </legend>
          <label className="flex items-center gap-3 text-[14px] text-acr-ink">
            <input
              type="radio"
              name="mikor"
              checked={!kesobb}
              onChange={() => setKesobb(false)}
              data-testid="mikor-most"
            />
            {t("giftCardPage.whenNow")}
          </label>
          <label className="flex items-center gap-3 text-[14px] text-acr-ink">
            <input
              type="radio"
              name="mikor"
              checked={kesobb}
              onChange={() => setKesobb(true)}
              data-testid="mikor-kesobb"
            />
            {t("giftCardPage.whenLater")}
          </label>
          {kesobb ? (
            <div className="grid grid-cols-2 gap-4">
              <PenztarMezo
                label={t("giftCardPage.whenDate")}
                name="send_day"
                type="date"
                value={nap}
                onChange={(e) => setNap(e.target.value)}
                required
                data-testid="kuldes-nap"
              />
              <PenztarMezo
                label={t("giftCardPage.whenTime")}
                name="send_time"
                type="time"
                value={ido}
                onChange={(e) => setIdo(e.target.value)}
                required
                data-testid="kuldes-ido"
              />
              <p className="col-span-2 text-[12px] text-acr-slate">
                {t("giftCardPage.whenHint")}
              </p>
            </div>
          ) : null}
        </fieldset>
      </div>

      <aside
        className="flex flex-col gap-4 border border-acr-line bg-acr-white p-5"
        aria-label={t("giftCardPage.previewHeading")}
      >
        <h2 className={KICSI}>{t("giftCardPage.previewHeading")}</h2>
        <div
          className="relative flex aspect-[16/10] flex-col justify-between overflow-hidden p-5 text-acr-white"
          style={{ background: valasztottDizajn?.hatter }}
          data-testid="elonezet"
        >
          {valasztottDizajn?.kep ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={valasztottDizajn.kep}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                data-testid="elonezet-kep"
              />
              {/* the white title and amount stay legible on a light picture too (measured on the test storefront, 12-14) */}
              <span
                aria-hidden="true"
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.1) 45%, rgba(0,0,0,0.55) 100%)",
                }}
                data-testid="elonezet-sotetites"
              />
            </>
          ) : null}
          <span className="relative text-[14px] font-medium uppercase tracking-[1.8px]">
            {t("giftCardPage.title")}
          </span>
          <span
            className="relative text-[32px] font-semibold"
            data-testid="elonezet-osszeg"
          >
            {osszeg !== null
              ? convertToLocale({ amount: osszeg, currency_code: "huf" })
              : " "}
          </span>
        </div>
        {uzenet.trim() ? (
          <p
            className="whitespace-pre-line text-[14px] leading-[22px] text-acr-ink"
            data-testid="elonezet-uzenet"
          >
            {uzenet.trim()}
          </p>
        ) : null}
        {kitol.trim() ? (
          <p
            className="text-[14px] text-acr-slate"
            data-testid="elonezet-kitol"
          >
            {t("giftCardPage.previewFrom", { name: kitol.trim() })}
          </p>
        ) : null}
        <p className="text-[12px] leading-[17px] text-acr-slate">
          {t("giftCardPage.validity")}
        </p>
        <p className="text-[12px] leading-[17px] text-acr-slate">
          {t("giftCardPage.payNote")}
        </p>
        {hiba ? (
          <p
            role="alert"
            className="text-[14px] text-acr-heritage"
            data-testid="ajandekkartya-hiba"
          >
            {t(hiba)}
          </p>
        ) : null}
        <PenztarGomb loading={folyik} data-testid="ajandekkartya-tovabb">
          {t("giftCardPage.submit")}
        </PenztarGomb>
      </aside>
    </form>
  )
}
