"use client"

import { useTranslate } from "@lib/i18n/use-translate"
import {
  retrieveOwnWithdrawalState,
  submitOwnWithdrawal,
} from "@lib/data/own-withdrawal"
import type { GuestWithdrawal } from "@lib/util/guest-order"
import { withdrawableItems } from "@lib/util/withdrawal"
import WithdrawalForm, {
  type WithdrawalItem,
} from "@modules/guest-order/components/withdrawal-form"
import WithdrawalList from "@modules/guest-order/components/withdrawal-list"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { useState } from "react"
import { helyorzoNelkul } from "@lib/i18n/helyorzo"

/**
 * THE SIGNED-IN CUSTOMER'S WITHDRAWAL (V0.3): the same two-step form as the guest page, sent with the session to the
 * customer's own order route.
 *
 * `liveAnimal`: the order holds a live animal (the shop's answer). Whether the right applies to a live animal is the
 * owner's and the lawyer's question, so the legal placeholder stands instead of the button, as on the guest page.
 * The declarations come from the shop when the page is drawn and from its answer to each new one.
 */
export default function RendelesElallas({
  orderId,
  orderNumber,
  items,
  liveAnimal,
  initialWithdrawals = [],
  cancelledBeforeDispatch = false,
}: {
  orderId: string
  orderNumber: string
  items: WithdrawalItem[]
  liveAnimal: boolean
  /** the declarations the shop already holds for the order (read when the page was drawn) */
  initialWithdrawals?: GuestWithdrawal[]
  /** called off before anything left the shop: only the declarations already made are shown */
  cancelledBeforeDispatch?: boolean
}) {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const [withdrawals, setWithdrawals] =
    useState<GuestWithdrawal[]>(initialWithdrawals)
  if (items.length === 0) return null
  if (cancelledBeforeDispatch && withdrawals.length === 0) return null
  const offered = withdrawableItems({ items, withdrawals })
  return (
    <section
      className="flex flex-col gap-3 border border-acr-line bg-acr-white p-[14px] small:p-[18px]"
      data-testid="rendeles-elallas"
    >
      <WithdrawalList
        orderNumber={orderNumber}
        withdrawals={withdrawals}
        items={items}
      />
      {cancelledBeforeDispatch ? null : liveAnimal ? (
        // a jogi szoveg meg hianyzik (helyorzo): ilyenkor a sor elmarad, az urlap sem jelenik meg (elo allatra nem kinaljuk)
        helyorzoNelkul(t("guestOrder.withdrawal.liveAnimal")) ? (
          <p
            className="text-[13px] text-acr-slate"
            data-testid="rendeles-elallas-elo-allat"
          >
            {helyorzoNelkul(t("guestOrder.withdrawal.liveAnimal"))}
          </p>
        ) : null
      ) : open ? (
        <WithdrawalForm
          orderNumber={orderNumber}
          items={offered}
          submit={(declaration) =>
            submitOwnWithdrawal({ orderId, ...declaration })
          }
          onFiled={(list) => {
            if (list) {
              setWithdrawals(list)
              return
            }
            // refused as already declared (two tabs, or a declaration made as a guest meanwhile): the refusal carries
            // no list, so read the shop's state again; the lines it holds then drop out of the offer
            void retrieveOwnWithdrawalState(orderId).then(
              (state) => state && setWithdrawals(state.withdrawals),
            )
          }}
          onClose={() => setOpen(false)}
        />
      ) : offered.length > 0 ? (
        <Button
          type="button"
          variant="secondary"
          onClick={() => setOpen(true)}
          data-testid="rendeles-elallas-nyito"
        >
          {t("guestOrder.withdrawal.openButton")}
        </Button>
      ) : null}
    </section>
  )
}
