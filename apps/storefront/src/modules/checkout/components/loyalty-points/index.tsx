"use client"

import type { Key } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { useTranslateFor } from "@lib/i18n/use-translate"
import { pontBevalt, pontLevesz, type PontEredmeny } from "@lib/data/husegpont"
import type { KosarJovairassal } from "@lib/util/ajandekkartya"
import {
  pontNezet,
  pontSzam,
  szamKiiras,
  type PontAllapot,
} from "@lib/util/husegpont"
import { convertToLocale } from "@lib/util/money"
import { BTN_SECONDARY, LINK } from "@modules/common/megjelenes"
import Trash from "@modules/common/icons/trash"
import { useParams } from "next/navigation"
import React, { useId, useState, useTransition } from "react"

const HALVANY = "text-small text-tk-muted"

/**
 * THE LOYALTY POINTS IN THE ORDER'S CARD (Picasso, 2026-12-31; states A1 to C5), under the gift card. Which state stands is `pontNezet`'s; here
 * is only its drawing and the two actions. On the cart page (`penztarban` false) the points are only named, they are used in the checkout, as the
 * gift card; points already on the cart can be taken off there too.
 *
 * `allapot` null: a guest, or the redemption is switched off: no row.
 */
export default function LoyaltyPoints({
  cart,
  allapot,
  penztarban = true,
}: {
  cart: KosarJovairassal & { currency_code: string }
  allapot: PontAllapot | "hiba" | null
  penztarban?: boolean
}) {
  const { countryCode } = useParams() as { countryCode: string }
  const t = useTranslateFor(localeOf(countryCode))
  const mezo = useId()
  const [nyitva, setNyitva] = useState(false)
  const [szoveg, setSzoveg] = useState("")
  const [rosszSzam, setRosszSzam] = useState(false)
  const [hiba, setHiba] = useState<string | null>(null)
  const [fut, indit] = useTransition()
  const penz = (amount: number) =>
    convertToLocale({ amount, currency_code: cart.currency_code })

  const nezet = pontNezet(cart, allapot)
  if (nezet.fajta === "rejtve") return null
  // on the cart page a failed read is not worth a sentence: nothing can be done with the points there
  if (nezet.fajta === "hiba")
    return penztarban ? (
      <p className={`${HALVANY} py-3`} data-testid="pont-hiba">
        {t("loyaltyPoints.unavailable")}
      </p>
    ) : null

  const muvelet = (
    hivas: () => Promise<PontEredmeny>,
    nemSikerult: Key = "loyaltyPoints.failed",
  ) =>
    indit(async () => {
      setHiba(null)
      const eredmeny = await hivas().catch((): PontEredmeny => ({
        ok: false,
        kod: nemSikerult,
      }))
      if (eredmeny.ok) {
        setNyitva(false)
        setSzoveg("")
      } else setHiba(t(eredmeny.kod))
    })

  const hibaSor = hiba ? (
    <p
      role="alert"
      className="mt-1.5 text-small text-tk-danger"
      data-testid="pont-uzenet"
    >
      {hiba}
    </p>
  ) : null

  if (nezet.fajta === "bevaltva")
    return (
      <div className="w-full" data-testid="pont-bevaltva">
        <div className="flex min-h-[var(--touch)] items-center justify-between">
          <span className="text-body font-medium text-tk-ink">
            {t("loyaltyPoints.applied", { amount: penz(nezet.osszeg) })}
          </span>
          <button
            type="button"
            className="-mr-[15px] flex size-11 items-center justify-center text-tk-ink"
            disabled={fut}
            onClick={() => muvelet(pontLevesz, "loyaltyPoints.removeFailed")}
            data-testid="pont-levesz"
          >
            <Trash size={14} />
            <span className="sr-only">{t("loyaltyPoints.remove")}</span>
          </button>
        </div>
        <p className={HALVANY} data-testid="pont-bevaltva-mondat">
          {t(
            nezet.vegyes
              ? "loyaltyPoints.mixedCart"
              : nezet.mindent
                ? "loyaltyPoints.coversAll"
                : "loyaltyPoints.restNote",
          )}
        </p>
        {hibaSor}
      </div>
    )

  // `pontNezet` shows these two only over a real answer
  const a = allapot as PontAllapot
  const cim = t("loyaltyPoints.have", { points: szamKiiras(a.balance) })
  const fej = (mondat: string) => (
    <div className="min-w-0">
      <p className="font-text text-body font-semibold text-tk-ink">{cim}</p>
      <p className={HALVANY} data-testid="pont-mondat">
        {mondat}
      </p>
    </div>
  )

  if (nezet.fajta === "akadaly") {
    const mondat =
      nezet.ok === "min_points"
        ? t("loyaltyPoints.underPoints", { min: szamKiiras(a.min_points) })
        : nezet.ok === "mixed_cart"
          ? t("loyaltyPoints.mixedCart")
          : nezet.ok === "gift_card"
            ? t("loyaltyPoints.withGiftCard")
            : penztarban
              ? t("loyaltyPoints.underOrder", {
                  min: penz(a.min_order),
                  missing: penz(a.missing_to_min_order),
                })
              : t("loyaltyPoints.cartFrom", { min: penz(a.min_order) })
    return (
      <div className="pb-1 pt-3" data-testid="pont-akadaly">
        {fej(mondat)}
      </div>
    )
  }

  if (!penztarban)
    return (
      <div className="pb-1 pt-3" data-testid="pont-kosar">
        {fej(t("loyaltyPoints.cart"))}
      </div>
    )

  const hatar = {
    min: szamKiiras(a.min_points),
    max: szamKiiras(nezet.pont),
  }
  const kuldes = (e: React.FormEvent) => {
    e.preventDefault()
    const pont = pontSzam(szoveg, a.min_points, nezet.pont)
    setRosszSzam(pont === null)
    if (pont !== null) muvelet(() => pontBevalt(pont))
  }

  return (
    <div className="pb-1 pt-3" data-testid="pont-bevalthato">
      <div className="flex items-center justify-between gap-4">
        {fej(
          t(
            nezet.mindent
              ? "loyaltyPoints.canTakeAll"
              : "loyaltyPoints.canTake",
            {
              amount: penz(
                nezet.mindent
                  ? Math.min(nezet.osszeg, cart.total ?? nezet.osszeg)
                  : nezet.osszeg,
              ),
            },
          ),
        )}
        {nyitva ? null : (
          <button
            type="button"
            className={`${BTN_SECONDARY} shrink-0`}
            disabled={fut}
            onClick={() => muvelet(() => pontBevalt())}
            data-testid="pont-bevalt"
          >
            {t("loyaltyPoints.apply")}
          </button>
        )}
      </div>
      {nyitva ? (
        <form onSubmit={kuldes} noValidate>
          <label
            htmlFor={mezo}
            className="mt-2 block text-small font-semibold text-tk-ink"
          >
            {t("loyaltyPoints.howMany")}
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              id={mezo}
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              className={`h-[var(--touch)] w-full min-w-0 rounded-[var(--r-btn)] border bg-tk-surface px-3 text-body text-tk-ink ${rosszSzam ? "border-tk-danger" : "border-tk-field"}`}
              value={szoveg}
              onChange={(e) => {
                setSzoveg(e.target.value)
                setRosszSzam(false)
              }}
              aria-invalid={rosszSzam || undefined}
              aria-describedby={`${mezo}-hatar`}
              data-testid="pont-mezo"
            />
            <button
              type="submit"
              className={`${BTN_SECONDARY} shrink-0`}
              disabled={fut}
              data-testid="pont-kevesebbet-bevalt"
            >
              {t("loyaltyPoints.applyFewer")}
            </button>
          </div>
          <p
            id={`${mezo}-hatar`}
            role={rosszSzam ? "alert" : undefined}
            className={`mt-1.5 text-small ${rosszSzam ? "text-tk-danger" : "text-tk-muted"}`}
            data-testid="pont-hatar"
          >
            {t(
              rosszSzam ? "loyaltyPoints.notBetween" : "loyaltyPoints.between",
              hatar,
            )}
          </p>
        </form>
      ) : /* when the least that may be used is all there is, there is no "fewer" */
      nezet.pont > a.min_points ? (
        <button
          type="button"
          className={`inline-flex min-h-[var(--touch)] items-center text-body ${LINK}`}
          onClick={() => setNyitva(true)}
          data-testid="pont-kevesebbet"
        >
          {t("loyaltyPoints.fewer")}
        </button>
      ) : null}
      {hibaSor}
    </div>
  )
}
