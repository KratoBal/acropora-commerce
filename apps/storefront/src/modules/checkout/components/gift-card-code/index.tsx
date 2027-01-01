"use client"

import { LINK } from "@modules/common/megjelenes"
import { useTranslateFor } from "@lib/i18n/use-translate"
import { Input, Label, Text } from "@modules/common/components/ui"
import { localeOf } from "@lib/i18n/locale"
import { useParams } from "next/navigation"
import React from "react"

import { applyGiftCard, removeGiftCard } from "@lib/data/cart"
import {
  ajandekkartyaJovairas,
  type KosarJovairassal,
} from "@lib/util/ajandekkartya"
import { pontJovairas } from "@lib/util/husegpont"
import { convertToLocale } from "@lib/util/money"
import Trash from "@modules/common/icons/trash"
import ErrorMessage from "../error-message"
import { SubmitButton } from "../submit-button"
import { digitalisKosar } from "@lib/util/ajandekkartya-vasarlas"

/**
 * AZ AJÁNDÉKKÁRTYA BEVÁLTÁSA (kártya 495c0007), a kedvezménykód mellett, külön mezőben: a kártya fizetőeszköz, nem
 * kedvezmény (a webshop kosár-jóváírásként viszi, a végösszegből vonja le). A kártyáról a webshop csak a rendelés
 * leadásakor von le; amíg a kosárban áll, bármikor levehető. A hibát kiírja (a kedvezménykód-mező szabálya).
 */
const GiftCardCode: React.FC<{
  cart: KosarJovairassal & { currency_code: string }
  /** a lapon számolt jóváírás, ha a lap mást ír ki, mint a kosár (a kosár lap a még nem választott szállítást nem számolja) */
  osszeg?: number
  /** a kosar lapjan a kodot nem kerjuk be, csak megmondjuk, hol irhato be: azon a lapon a bolton kivuli szkriptek is futnak (`kulso-szkript.ts`) */
  bekeres?: boolean
}> = ({ cart, osszeg, bekeres = true }) => {
  const { countryCode } = useParams() as { countryCode: string }
  const t = useTranslateFor(localeOf(countryCode))
  const [isOpen, setIsOpen] = React.useState(false)
  const [errorMessage, setErrorMessage] = React.useState("")
  const jovairas = ajandekkartyaJovairas(cart)
  // a card and the points do not go together: the customer reads it here, not from a refusal
  const pontMellett = !jovairas && !!pontJovairas(cart)

  const bevalt = async (formData: FormData) => {
    setErrorMessage("")
    const code = formData.get("code")?.toString().trim()
    if (!code) return
    const eredmeny = await applyGiftCard(code)
    if (!eredmeny.ok) setErrorMessage(eredmeny.szerverUzenet ?? t(eredmeny.kod))
    const input = document.getElementById(
      "gift-card-input",
    ) as HTMLInputElement | null
    if (input && eredmeny.ok) input.value = ""
  }

  const levesz = async () => {
    setErrorMessage("")
    const eredmeny = await removeGiftCard()
    if (!eredmeny.ok) setErrorMessage(eredmeny.szerverUzenet ?? t(eredmeny.kod))
  }

  return (
    <div className="w-full flex flex-col txt-medium">
      {jovairas ? (
        <div
          className="flex items-center justify-between w-full mb-2"
          data-testid="gift-card-row"
        >
          <Text className="txt-small-plus">
            {t("cartPage.giftCard")}
            {jovairas.utolso4 ? ` (…${jovairas.utolso4})` : ""}: -{" "}
            {convertToLocale({
              amount: osszeg ?? jovairas.osszeg,
              currency_code: cart.currency_code,
            })}
          </Text>
          <button
            type="button"
            // the whole touch area takes the click, the icon stays at the card's edge
            className="-mr-[15px] flex size-11 items-center justify-center"
            onClick={() => void levesz()}
            data-testid="remove-gift-card-button"
          >
            <Trash size={14} />
            <span className="sr-only">{t("cartPage.giftCardRemove")}</span>
          </button>
        </div>
      ) : null}
      {jovairas && Math.round(cart.total ?? 0) > 0 ? (
        /* a jovairas utan a webshop a fizetesi munkamenetet eldobja (a vegosszeg valtozott): a maradekhoz ujra kell valasztani */
        <Text
          className="txt-small text-acr-slate mb-2"
          data-testid="gift-card-rest-note"
        >
          {t("cartPage.giftCardRestNote")}
        </Text>
      ) : null}
      {pontMellett ? (
        <p
          className="py-2 text-small text-tk-muted"
          data-testid="gift-card-with-points"
        >
          {t("loyaltyPoints.noGiftCard")}
        </p>
      ) : null}
      {jovairas || pontMellett || bekeres ? null : (
        <Text
          className="flex min-h-[var(--touch)] items-center text-body text-tk-ink"
          data-testid="gift-card-at-checkout"
        >
          {t("cartPage.giftCardAtCheckout")}
        </Text>
      )}
      {jovairas || pontMellett || !bekeres ? null : (
        <form action={(a) => bevalt(a)} className="w-full mb-0">
          <Label className="flex gap-x-1 my-0 items-center">
            <button
              onClick={() => setIsOpen(!isOpen)}
              type="button"
              className={`inline-flex min-h-[var(--touch)] items-center text-body ${LINK}`}
              data-testid="add-gift-card-button"
            >
              {t("cartPage.giftCardAdd")}
            </button>
          </Label>
          {isOpen && (
            <div className="flex w-full gap-x-2">
              <Input
                className="size-full"
                id="gift-card-input"
                name="code"
                type="text"
                autoComplete="off"
                data-testid="gift-card-input"
              />
              <SubmitButton
                variant="secondary"
                data-testid="gift-card-apply-button"
              >
                {t("cartPage.giftCardApply")}
              </SubmitButton>
            </div>
          )}
        </form>
      )}
      <ErrorMessage
        error={errorMessage}
        data-testid="gift-card-error-message"
      />
    </div>
  )
}

/** Csak ajandekkartya a kosarban (fc2b3d19, S4): kartya nem fizethet kartyat, es a kartya-sor nem kedvezmenyezheto, tehat a mezo nem all. */
const GiftCardCodeHaVanMit: React.FC<
  React.ComponentProps<typeof GiftCardCode> & {
    cart: NonNullable<Parameters<typeof digitalisKosar>[0]>
  }
> = (props) => (digitalisKosar(props.cart) ? null : <GiftCardCode {...props} />)

export default GiftCardCodeHaVanMit
