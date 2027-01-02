"use client"

import type { Key } from "@lib/i18n/dictionary"
import { DEFAULT_LOCALE } from "@lib/i18n/locale"
import { useLocale, useTranslateFor } from "@lib/i18n/use-translate"
import {
  carrierName,
  isSplitPurchase,
  orderedForPage,
  CALLED_OFF_MAYBE_PAID_TEXT,
  CALLED_OFF_REFUND_TEXT,
  CANCELLED_UNPAID_TEXT_KEYS,
  paymentTextKeys,
  safeTrackingUrl,
  statusTextKeys,
  type GuestOrder,
  type GuestProblemReport,
  type GuestWithdrawal,
} from "@lib/util/guest-order"
import { penzNelkulLemondott } from "@lib/util/penz-nelkul"
import { levonasSorok, sorAr } from "@lib/util/levonas-sorok"
import { convertToLocale } from "@lib/util/money"
import {
  lemondott,
  vegosszeg,
  visszateritestIgerhet,
} from "@lib/util/lemondott-rendeles"
import { submitWithdrawal } from "@lib/data/withdrawal"
import { A2Button as Button } from "@modules/common/components/a2-button"
import VisszajaroLista from "@modules/common/components/visszajaro"
import { useState } from "react"

import { kindKey } from "@lib/util/problem-report"
import { withdrawableItems, withdrawalOffer } from "@lib/util/withdrawal"

import GuestInvoice from "./guest-invoice"
import ProblemReportForm from "./problem-report-form"
import WithdrawalForm from "./withdrawal-form"
import WithdrawalList from "./withdrawal-list"
import { helyorzoNelkul } from "@lib/i18n/helyorzo"

/** `reports`: the order's list from the shop's answer, when it came with one. */
export type ReportsChanged = (
  displayId: GuestOrder["display_id"],
  reports?: GuestProblemReport[],
) => void

/** `withdrawals`: the order's list of declarations from the shop's answer, when it came with one. */
export type WithdrawalsChanged = (
  displayId: GuestOrder["display_id"],
  withdrawals?: GuestWithdrawal[],
) => void

/**
 * THE GUEST ORDER PAGE'S ANSWER (V1.1): one block per order, a mixed cart's two orders under one
 * notice. PURE DISPLAY: it gets the orders the backend named and draws them; the decisions
 * (which block, which text, whether a link may stand) are in `@lib/util/guest-order`.
 *
 * NOTHING HERE IS BUILT BY THE SHOP: the tracking button is the link the carrier gave, and without
 * one the page says so and shows the number only.
 */
/** The payment line that carries the balance after an advance (`guestOrder.payment.advanceReceived`). */
const ADVANCE_TEXT = "guestOrder.payment.advanceReceived.text"
/** Under the balance: the number to name on its transfer (acrobot 63071), only when the shop sent one. */
const ADVANCE_REFERENCE = "guestOrder.payment.advanceReceived.reference"

export default function GuestOrderView({
  orders,
  email,
  onReportsChanged,
  onWithdrawalsChanged,
}: {
  orders: GuestOrder[]
  /**
   * The address the customer opened the orders with. With it, each order offers the problem report
   * ("Probléma a szállítmánnyal", V1.2); without it (a display with no way to file) the button is not drawn.
   */
  email?: string
  /**
   * A report was filed (the order's new list comes with it) or refused as already reported (no list: the page reads
   * the orders again), so the list under the order is current.
   */
  onReportsChanged?: ReportsChanged
  /** A declaration was made (the order's new list comes with it) or refused as already declared (no list: read again). */
  onWithdrawalsChanged?: WithdrawalsChanged
}) {
  const locale = useLocale()
  const t = useTranslateFor(locale)
  const ordered = orderedForPage(orders)
  const split = isSplitPurchase(ordered)
  return (
    <div className="flex flex-col gap-y-8" data-testid="guest-order-view">
      {/* its sentence says that one order is shipped and the other waits in the store: untrue once either is called off */}
      {split &&
        !ordered.some((order) =>
          lemondott(order.canceled, order.business_status?.status),
        ) && (
          <p
            className="border border-acr-heritage px-4 py-3 text-[14px] text-acr-ink"
            data-testid="guest-order-split"
          >
            {t("guestOrder.splitNotice")}
          </p>
        )}
      {ordered.map((order) => (
        <OrderBlock
          key={String(order.display_id)}
          order={order}
          email={email}
          onReportsChanged={onReportsChanged}
          onWithdrawalsChanged={onWithdrawalsChanged}
          heading={
            split
              ? order.shipping?.store_pickup
                ? t("guestOrder.blockPickup")
                : t("guestOrder.blockShipped")
              : null
          }
        />
      ))}
    </div>
  )
}

/**
 * THE COD FEE LINE IN THE PAGE'S LANGUAGE (9e7194e8): its stored title is Hungarian. Renamed once, on the order's lines,
 * so the list and every form under it (problem report, withdrawal, the declarations made) say the same.
 */
const withFeeNamed = (order: GuestOrder, name: string): GuestOrder => ({
  ...order,
  items: order.items.map((item) =>
    item.cod_fee ? { ...item, title: name } : item,
  ),
})

function OrderBlock({
  order: stored,
  heading,
  email,
  onReportsChanged,
  onWithdrawalsChanged,
}: {
  order: GuestOrder
  heading: string | null
  email?: string
  onReportsChanged?: ReportsChanged
  onWithdrawalsChanged?: WithdrawalsChanged
}) {
  const locale = useLocale()
  const t = useTranslateFor(locale)
  const order =
    locale === DEFAULT_LOCALE
      ? stored
      : withFeeNamed(stored, t("cartPage.codFee"))
  const [reporting, setReporting] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const offer = withdrawalOffer(order)
  const money = (amount: number) =>
    convertToLocale({ amount, currency_code: order.currency_code })
  const calledOff = lemondott(order.canceled, order.business_status?.status)
  const osszegek = [
    ...order.items.map((item) => item.total),
    ...(order.shipping ? [order.shipping.amount] : []),
  ]
  const penzNelkul = penzNelkulLemondott({
    lemondott: calledOff,
    fizetesiAllapot: order.payment_status,
    osszegek,
    pontok: order.points_credit ?? 0,
    ajandekkartya: order.gift_card ?? 0,
  })
  const allapot = order.business_status
    ? statusTextKeys(order.business_status.status)
    : null
  // "visszatérítjük, 14 napon belül" stands only where money is still to go back; an order cancelled in Medusa whose business
  // status was left behind ("Beérkezett") says that it is cancelled (card 73146abe)
  const status = !calledOff
    ? allapot
    : {
        label:
          !penzNelkul &&
          order.business_status?.status === "closed_unsuccessfully" &&
          allapot
            ? allapot.label
            : CANCELLED_UNPAID_TEXT_KEYS.label,
        text:
          !penzNelkul &&
          visszateritestIgerhet({
            refunds: order.refunds,
            fizetesiAllapot: order.payment_status,
            ajandekkartya: order.gift_card,
          })
            ? CALLED_OFF_REFUND_TEXT
            : order.payment_on_shipped_order
              ? CALLED_OFF_MAYBE_PAID_TEXT
              : CANCELLED_UNPAID_TEXT_KEYS.text,
      }
  const fizetesiSor = paymentTextKeys(
    order.payment_status,
    order.payment_kind ?? null,
    order.total,
    {
      giftCard: !!order.gift_card,
      canceled: order.canceled,
      business: order.business_status?.status,
    },
  )
  // a called-off order's parts are named one by one, in place of the payment status' one word (card e909a98d)
  const payment = penzNelkul || order.refunds?.length ? null : fizetesiSor
  const placed = order.created_at
    ? new Intl.DateTimeFormat(locale === "hu" ? "hu-HU" : "en-GB", {
        timeZone: "Europe/Budapest",
        year: "numeric",
        month: locale === "hu" ? "numeric" : "short",
        day: "numeric",
      }).format(new Date(order.created_at))
    : null
  const point = order.shipping?.pickup_point
  const tracking = order.tracking
  const trackingUrl = tracking ? safeTrackingUrl(tracking.url) : null
  return (
    <section
      className="flex flex-col gap-y-4"
      data-testid={`guest-order-${order.display_id}`}
    >
      <header className="flex flex-col gap-y-1">
        {heading && (
          <p className="text-[11px] font-bold tracking-[0.08em] text-acr-heritage">
            {heading}
          </p>
        )}
        <h2 className="text-[20px] font-semibold text-acr-ink">
          {t("guestOrder.orderNumber", { number: order.display_id })}
        </h2>
        {placed && (
          <p className="text-[13px] text-acr-slate">
            {t("guestOrder.placedOn", { date: placed })}
          </p>
        )}
      </header>

      <div className="flex flex-col gap-y-1" data-testid="guest-order-status">
        <p className="text-[11px] font-bold tracking-[0.08em] text-acr-slate">
          {t("guestOrder.statusHeading")}
        </p>
        {(order.business_status || calledOff) && (
          <>
            <p className="text-[16px] font-semibold text-acr-ink">
              {status ? t(status.label) : order.business_status?.label}
            </p>
            {status && (
              <p className="text-[14px] text-acr-ink">{t(status.text)}</p>
            )}
          </>
        )}
      </div>

      {payment && (
        <div
          className="flex flex-col gap-y-1"
          data-testid="guest-order-payment"
        >
          <p className="text-[11px] font-bold tracking-[0.08em] text-acr-slate">
            {t("guestOrder.paymentHeading")}
          </p>
          <p className="text-[16px] font-semibold text-acr-ink">
            {t(payment.label)}
          </p>
          {payment.text === ADVANCE_TEXT ? (
            // after an advance (card d31a66a3, 2b; acrobot 61267): the balance, or no line when the shop sent none
            order.outstanding != null && (
              <>
                <p
                  className="text-[14px] text-acr-ink"
                  data-testid="guest-order-outstanding"
                >
                  {t(payment.text, { amount: money(order.outstanding) })}
                </p>
                {/* no number, no sentence: an empty placeholder never goes out (acrobot 63071) */}
                {order.balance_reference ? (
                  <p
                    className="text-[14px] text-acr-ink"
                    data-testid="guest-order-balance-reference"
                  >
                    {t(ADVANCE_REFERENCE, {
                      proformaNumber: order.balance_reference,
                    })}
                  </p>
                ) : null}
              </>
            )
          ) : (
            <p className="text-[14px] text-acr-ink">{t(payment.text)}</p>
          )}
        </div>
      )}

      {order.refunds?.length ? (
        <div
          className="flex flex-col gap-y-1"
          data-testid="guest-order-refunds"
        >
          <p className="text-[11px] font-bold tracking-[0.08em] text-acr-slate">
            {t("guestOrder.paymentHeading")}
          </p>
          <VisszajaroLista
            refunds={order.refunds}
            currencyCode={order.currency_code}
            t={t}
            className="gap-y-1 text-[16px] font-semibold text-acr-ink"
          />
          {order.refunds.some((part) => part.kind === "card" && part.done) && (
            <p className="text-[14px] text-acr-ink">
              {t("guestOrder.refunds.bankNote")}
            </p>
          )}
        </div>
      ) : null}

      <div className="flex flex-col gap-y-1" data-testid="guest-order-tracking">
        {order.shipping && !order.shipping.store_pickup && (
          <>
            {tracking && (
              <p className="text-[14px] text-acr-ink">
                {t("guestOrder.carrierLine", {
                  carrier: carrierName(tracking.carrier),
                })}
              </p>
            )}
            {point && (
              <p className="text-[14px] text-acr-ink">
                {point.address
                  ? t("guestOrder.pickupPoint", {
                      name: point.name,
                      address: point.address,
                    })
                  : t("guestOrder.pickupPointNameOnly", { name: point.name })}
              </p>
            )}
            {tracking ? (
              <>
                <p className="text-[14px] text-acr-ink">
                  {t("guestOrder.trackingNumber", { number: tracking.number })}
                </p>
                {trackingUrl ? (
                  <a
                    href={trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-block w-fit border border-acr-ink px-4 py-2 text-[14px] font-semibold text-acr-ink"
                    data-testid="guest-order-tracking-link"
                  >
                    {t("guestOrder.trackingButton")}
                  </a>
                ) : (
                  <p className="text-[13px] text-acr-slate">
                    {t("guestOrder.trackingNoLink")}
                  </p>
                )}
              </>
            ) : calledOff ? null : (
              <p className="text-[13px] text-acr-slate">
                {t("guestOrder.trackingNone")}
              </p>
            )}
          </>
        )}
      </div>

      <ul className="flex flex-col gap-y-1 text-[14px] text-acr-ink">
        <li className="text-[11px] font-bold tracking-[0.08em] text-acr-slate">
          {t("guestOrder.itemsHeading")}
        </li>
        {order.items.map((item, index) => (
          <li key={index} className="flex justify-between gap-x-4">
            <span>
              {item.title} × {item.quantity}
            </span>
            <span className="whitespace-nowrap">
              {money(sorAr(order.discount, item.total, item.original_total))}
            </span>
          </li>
        ))}
        {order.shipping && (
          <li className="flex justify-between gap-x-4 text-acr-slate">
            <span>
              {t("guestOrder.shippingLine", {
                // the Hungarian page shows the shop's own name, as the account does
                name:
                  locale === DEFAULT_LOCALE
                    ? order.shipping.method_name
                    : order.shipping.method_name_key
                      ? t(order.shipping.method_name_key as Key)
                      : (order.shipping.method_name_fixed ??
                        order.shipping.method_name),
              })}
            </span>
            {order.shipping.amount !== undefined && (
              <span className="whitespace-nowrap">
                {money(
                  sorAr(
                    order.discount,
                    order.shipping.amount,
                    order.shipping.original_amount,
                  ),
                )}
              </span>
            )}
          </li>
        )}
        {/* a canceled order's total is counted from its lines: nothing is taken off it as given back */}
        {levonasSorok(
          order.canceled ? { ...order, refunded: undefined } : order,
          t,
        ).map((sor) => (
          <li
            key={sor.cimke}
            className="flex justify-between gap-x-4 text-acr-slate"
            data-testid="guest-order-levonas"
          >
            <span>{sor.cimke}</span>
            <span className="whitespace-nowrap">{money(sor.osszeg)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-x-4 border-t border-acr-slate/30 pt-1 font-semibold">
          <span>{t("guestOrder.totalLine")}</span>
          <span className="whitespace-nowrap" data-testid="guest-order-total">
            {money(
              vegosszeg({
                canceled: order.canceled,
                total: order.total,
                osszegek,
                ajandekkartya: order.gift_card,
                pontok: order.points_credit,
              }),
            )}
          </span>
        </li>
      </ul>

      {order.problem_reports && order.problem_reports.length > 0 && (
        <div
          className="flex flex-col gap-y-1 text-[14px] text-acr-ink"
          data-testid={`problem-reports-${order.display_id}`}
        >
          <p className="text-[11px] font-bold tracking-[0.08em] text-acr-slate">
            {t("guestOrder.problem.reportsTitle")}
          </p>
          <ul className="flex flex-col gap-y-2">
            {order.problem_reports.map((report) => (
              <li key={report.id} className="flex flex-col">
                <span>
                  {t(kindKey(report.kind))} ·{" "}
                  {new Intl.DateTimeFormat(
                    locale === "hu" ? "hu-HU" : "en-GB",
                    {
                      timeZone: "Europe/Budapest",
                      year: "numeric",
                      month: locale === "hu" ? "numeric" : "short",
                      day: "numeric",
                    },
                  ).format(new Date(report.created_at))}
                </span>
                <span className="text-[13px] text-acr-slate">
                  {t("guestOrder.problem.reportRef", { id: report.id })} ·{" "}
                  {t(
                    report.stage === "in_progress"
                      ? "guestOrder.problem.stageInProgress"
                      : "guestOrder.problem.stageReceived",
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <WithdrawalList
        orderNumber={String(order.display_id)}
        withdrawals={order.withdrawals ?? []}
        items={order.items}
      />

      {email && order.items.length > 0 && (
        <div className="flex flex-col gap-y-3">
          {order.invoice_available !== false && (
            <GuestInvoice order={order} email={email} />
          )}
          {!reporting && !order.cancelled_before_dispatch && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setReporting(true)}
              data-testid={`problem-open-${order.display_id}`}
            >
              {t("guestOrder.problem.openButton")}
            </Button>
          )}
          {reporting && (
            <ProblemReportForm
              order={order}
              email={email}
              onFiled={(reports) =>
                onReportsChanged?.(order.display_id, reports)
              }
              onClose={() => setReporting(false)}
            />
          )}
          {offer === "button" && !withdrawing && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setWithdrawing(true)}
              data-testid={`withdrawal-open-${order.display_id}`}
            >
              {t("guestOrder.withdrawal.openButton")}
            </Button>
          )}
          {/*
            THE FORM STAYS WHILE IT IS OPEN, WHATEVER THE OFFER BECOMES (test shop, 2026-11-09): a successful declaration
            puts every line among the declared ones, so the offer turns to "none" and the button branch went with it,
            taking the form's own "Megkaptuk az elállási nyilatkozatodat" screen along before the customer could read
            it. The form is the customer's confirmation: it goes only when the customer closes it. A form is opened
            from the button, so it is never open for an order that holds a live animal.
          */}
          {withdrawing && offer !== "live_animal" && (
            <WithdrawalForm
              orderNumber={String(order.display_id)}
              items={withdrawableItems(order)}
              submit={(declaration) =>
                submitWithdrawal({
                  orderNumber: String(order.display_id),
                  email,
                  ...declaration,
                })
              }
              onFiled={(withdrawals) =>
                onWithdrawalsChanged?.(order.display_id, withdrawals)
              }
              onClose={() => setWithdrawing(false)}
            />
          )}
          {offer === "live_animal" &&
            helyorzoNelkul(t("guestOrder.withdrawal.liveAnimal")) && (
              <p
                className="text-[13px] text-acr-slate"
                data-testid={`withdrawal-live-${order.display_id}`}
              >
                {helyorzoNelkul(t("guestOrder.withdrawal.liveAnimal"))}
              </p>
            )}
        </div>
      )}
    </section>
  )
}
