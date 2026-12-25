import type { Key, Translate } from "@lib/i18n/dictionary"
import { convertToLocale } from "@lib/util/money"

/**
 * WHAT GOES BACK TO THE CUSTOMER OF A CALLED-OFF ORDER (card e909a98d), in words. The shop sends the parts (backend
 * `workflows/utils/order-refunds.ts`): each means of payment with its amount and whether the money really went back. The
 * account's list, the order's page and the guest page all write their sentences here, so they cannot say different things.
 * Nothing is decided from the payment status: a part the shop calls pending reads as pending.
 */
export type Visszajaro = {
  kind: "gift_card" | "card" | "card_hold" | "transfer" | "other" | "points"
  /** in the order's currency; of `points`, how many points */
  amount: number
  done: boolean
}

const CSOPORT: Record<Visszajaro["kind"], string> = {
  gift_card: "giftCard",
  card: "card",
  card_hold: "cardHold",
  transfer: "transfer",
  other: "other",
  points: "points",
}

/** `ertek`: the part as it is written, money or points. */
export type VisszajaroSor = { cimke: string; ertek: string }

export const visszajaroSorok = (
  refunds: readonly Visszajaro[] | null | undefined,
  t: Translate,
  currencyCode: string,
): VisszajaroSor[] =>
  (refunds ?? []).map(({ kind, amount, done }) => ({
    // a kind a newer shop may send falls back to the sentence that names no means of payment
    cimke: t(
      `guestOrder.refunds.${CSOPORT[kind] ?? "other"}.${done ? "done" : "pending"}` as Key,
    ),
    ertek:
      kind === "points"
        ? t("guestOrder.refunds.pointsAmount", { count: amount })
        : convertToLocale({ amount, currency_code: currencyCode }),
  }))
