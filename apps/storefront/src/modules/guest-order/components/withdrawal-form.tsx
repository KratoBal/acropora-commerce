"use client"

import type { WithdrawalResult } from "@lib/data/withdrawal-post"
import { CEG } from "@lib/ceg"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { LINK } from "@modules/common/megjelenes"
import { useLocale, useTranslateFor } from "@lib/i18n/use-translate"
import { type Key } from "@lib/i18n/dictionary"
import type { GuestWithdrawal } from "@lib/util/guest-order"
import {
  cleanedName,
  withdrawalFailureKey,
  withdrawalMayStand,
  withdrawalFormErrors,
  type WithdrawalFormErrors,
} from "@lib/util/withdrawal"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { useState, useTransition, type FormEvent } from "react"
import { helyorzoNelkul } from "@lib/i18n/helyorzo"

/**
 * THE WITHDRAWAL FORM (V0.3): "Elállás a szerződéstől". It opens under an order (the guest page, and the signed-in
 * customer's order page) and files a declaration for THAT order through `submit`, which the page binds to its own way
 * in (the order's number and the address the guest typed, or the session). Two steps, because a declaration is not undone by closing the page: the lines and the name first, then a screen
 * that repeats exactly what will be sent, and only its own button sends. EVERYTHING the customer typed stays on a
 * failure (the text says so). The legal placeholders ([KITÖLTENDŐ]) stand as they are: whether, for what and until
 * when the right applies is the owner's and the lawyer's, not this form's.
 */
export type WithdrawalItem = { id: string; title: string; quantity: number }

export default function WithdrawalForm({
  orderNumber,
  items: offered,
  submit,
  onClose,
  onFiled,
}: {
  /** the number the customer knows: it names the order in the confirmation and keys the form's test ids */
  orderNumber: string
  /** the lines a NEW declaration may still name (the page leaves out the ones a declaration already holds) */
  items: WithdrawalItem[]
  submit: (input: {
    customerName: string
    itemIds: string[]
  }) => Promise<WithdrawalResult>
  onClose: () => void
  /**
   * The shop took the declaration (with the order's list of declarations as it answered), or refused it as already
   * declared (no list: the failed answer carries nothing but its status, so the page reads the orders again).
   */
  onFiled?: (withdrawals?: GuestWithdrawal[]) => void
}) {
  const locale = useLocale()
  const t = useTranslateFor(locale)
  const [itemIds, setItemIds] = useState<string[]>([])
  const [name, setName] = useState("")
  const [errors, setErrors] = useState<WithdrawalFormErrors>({})
  const [confirming, setConfirming] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; skipped: string[] } | null>(
    null,
  )
  const [pending, startTransition] = useTransition()
  // the lines as they were when the form opened: a line that gets a declaration drops out of `offered` (the page reads
  // the orders again), but the note of a partly taken request still names it
  const [opened] = useState(offered)
  const titleOf = (id: string) => opened.find((item) => item.id === id)?.title
  // ONLY the marked lines that are still offered: after a refusal the page reads the orders again and a line that has a
  // declaration now drops out of the list, but its id would stay in `itemIds`. The screen and the sent declaration must
  // be the same set (a legal declaration), so every use below goes through this.
  const selectedIds = offered
    .filter((item) => itemIds.includes(item.id))
    .map((item) => item.id)

  const next = (event: FormEvent) => {
    event.preventDefault()
    setFailure(null)
    const found = withdrawalFormErrors({ itemIds: selectedIds, name })
    setErrors(found)
    if (Object.keys(found).length === 0) setConfirming(true)
  }

  const send = () => {
    setFailure(null)
    startTransition(async () => {
      const result = await submit({
        customerName: cleanedName(name),
        itemIds: selectedIds,
      })
      if (result.ok) {
        setDone({
          id: result.withdrawalId,
          skipped: result.alreadyDeclaredItemIds,
        })
        onFiled?.(result.withdrawals)
        return
      }
      // back to the first step: the customer sees what was typed and can change it
      setConfirming(false)
      // a refusal as already declared, or an answer that did not come back (the declaration may stand): read the shop again
      if (withdrawalMayStand(result.failure)) onFiled?.()
      setFailure(t(withdrawalFailureKey(result.failure)))
    })
  }

  if (done) {
    const skipped = done.skipped
      .map(titleOf)
      .filter((title): title is string => Boolean(title))
    return (
      <div
        className="flex flex-col gap-y-3 border border-acr-heritage px-4 py-3"
        data-testid="withdrawal-done"
      >
        <p className="text-[14px] text-acr-ink">
          {t("guestOrder.withdrawal.done", { id: done.id })}
        </p>
        {skipped.length > 0 && (
          <p
            className="text-[13px] text-acr-slate"
            data-testid="withdrawal-done-partial"
          >
            {t("guestOrder.withdrawal.donePartial", {
              items: skipped.join(", "),
            })}
          </p>
        )}
        <Button type="button" variant="compact" onClick={onClose}>
          {t("guestOrder.withdrawal.close")}
        </Button>
      </div>
    )
  }

  const fieldError = (key: Key | undefined, id: string) =>
    key ? (
      <p role="alert" className="text-[13px] text-acr-ink" data-testid={id}>
        {t(key)}
      </p>
    ) : null

  if (confirming)
    return (
      <div
        className="flex flex-col gap-y-4 border border-acr-slate/30 px-4 py-4"
        data-testid={`withdrawal-confirm-${orderNumber}`}
      >
        <h3 className="text-[16px] font-semibold text-acr-ink">
          {t("guestOrder.withdrawal.confirmTitle")}
        </h3>
        <p className="text-[14px] text-acr-ink">
          {t("guestOrder.withdrawal.confirmText", { number: orderNumber })}
        </p>
        <ul
          className="flex list-disc flex-col gap-y-1 pl-5 text-[14px] text-acr-ink"
          data-testid="withdrawal-confirm-items"
        >
          {offered
            .filter((item) => selectedIds.includes(item.id))
            .map((item) => (
              <li key={item.id}>
                {item.title} × {item.quantity}
              </li>
            ))}
        </ul>
        <p className="text-[14px] text-acr-ink">
          {t("guestOrder.withdrawal.confirmName", { name: cleanedName(name) })}
        </p>
        {/* a felulet TENYE (nincs visszavonasi ut a boltban: se vegpont, se felulet; az egyedi index az ujranyilatkozast is tiltja), nem jogi allitas; a telefon a lablec forrasabol (`CEG`) */}
        <p
          className="text-[14px] text-acr-ink"
          data-testid="withdrawal-irreversible"
        >
          {t("guestOrder.withdrawal.irreversibleLead")}
          <LocalizedClientLink
            href="/elerhetosegek"
            className={LINK}
            data-testid="withdrawal-irreversible-write"
          >
            {t("guestOrder.withdrawal.irreversibleWrite")}
          </LocalizedClientLink>
          {t("guestOrder.withdrawal.irreversibleOr")}
          <a
            href={`tel:${CEG.telefon.replace(/[^+\d]/g, "")}`}
            className={LINK}
            data-testid="withdrawal-irreversible-call"
          >
            {t("guestOrder.withdrawal.irreversibleCall")}
          </a>
          .
        </p>
        <div className="flex flex-wrap gap-3">
          {/* A v2: VESZELYES szint: a visszafordithatatlan, jogi muvelet (az elallasi nyilatkozat beküldese), a megerosito lepes UTAN (Picasso Gomb-szintek) */}
          <Button
            type="button"
            variant="danger"
            disabled={pending}
            onClick={send}
            data-testid="withdrawal-send"
          >
            {pending
              ? t("guestOrder.withdrawal.sending")
              : t("guestOrder.withdrawal.confirmButton")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => setConfirming(false)}
            data-testid="withdrawal-back"
          >
            {t("guestOrder.withdrawal.back")}
          </Button>
        </div>
      </div>
    )

  return (
    <form
      onSubmit={next}
      noValidate
      className="flex flex-col gap-y-4 border border-acr-slate/30 px-4 py-4"
      data-testid={`withdrawal-form-${orderNumber}`}
    >
      <div className="flex flex-col gap-y-1">
        <h3 className="text-[16px] font-semibold text-acr-ink">
          {t("guestOrder.withdrawal.title")}
        </h3>
        {helyorzoNelkul(t("guestOrder.withdrawal.intro")) && (
          <p className="text-[13px] text-acr-slate">
            {helyorzoNelkul(t("guestOrder.withdrawal.intro"))}
          </p>
        )}
        <p
          className="text-[13px] text-acr-slate"
          data-testid="withdrawal-cod-fee-note"
        >
          {t("guestOrder.withdrawal.codFeeNote")}
        </p>
      </div>

      <fieldset className="flex flex-col gap-y-1">
        <legend className="text-[14px] font-semibold text-acr-ink">
          {t("guestOrder.withdrawal.itemsLabel")}
        </legend>
        {offered.map((item) => (
          <label
            key={item.id}
            className="flex items-center gap-x-2 text-[14px] text-acr-ink"
          >
            <input
              type="checkbox"
              checked={itemIds.includes(item.id)}
              onChange={(event) =>
                setItemIds((current) =>
                  event.target.checked
                    ? [...current, item.id]
                    : current.filter((id) => id !== item.id),
                )
              }
            />
            {item.title} × {item.quantity}
          </label>
        ))}
        {fieldError(errors.itemIds, "withdrawal-items-error")}
      </fieldset>

      <div className="flex flex-col gap-y-1">
        <label
          htmlFor={`withdrawal-name-${orderNumber}`}
          className="text-[14px] font-semibold text-acr-ink"
        >
          {t("guestOrder.withdrawal.nameLabel")}
        </label>
        <input
          id={`withdrawal-name-${orderNumber}`}
          type="text"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="border border-acr-slate/40 px-3 py-2 text-[15px] text-acr-ink"
        />
        <p className="text-[13px] text-acr-slate">
          {t("guestOrder.withdrawal.nameHelp")}
        </p>
        {fieldError(errors.name, "withdrawal-name-error")}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="compact" data-testid="withdrawal-next">
          {t("guestOrder.withdrawal.next")}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          {t("guestOrder.withdrawal.close")}
        </Button>
      </div>
      {failure && (
        <p
          role="alert"
          className="text-[14px] text-acr-ink"
          data-testid="withdrawal-failure"
        >
          {failure}
        </p>
      )}
    </form>
  )
}
