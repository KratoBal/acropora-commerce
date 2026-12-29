import { errorText } from "./error-text";
import { MedusaError } from "@medusajs/framework/utils";

import { buildProviderRoleMap, resolvePaymentRole } from "./payment-providers";
import type { SharedCaptureOperations } from "./shared-stripe-capture";

export type PayAtStoreCaptureResult =
  | {
      captured: false;
      reason:
        "no_order" | "not_pay_at_store" | "already_captured" | "nothing_owed";
    }
  | { captured: true; amount: number };

/**
 * "MEGRENDELÉS LEZÁRVA" SETTLES THE PAY-AT-STORE PAYMENT (the click-through, B4; acrobot 76044). The customer pays at the counter
 * when the order is picked up, and the OS invoices it as paid (Készpénz or Bankkártya, due the same day, #3584). Until now the
 * close left the shop's payment AUTHORIZED with nothing captured: the order was closed and paid, the payment said it was still
 * to come. The close now books what was taken: the order's current total, less a difference already paid, never more than the
 * payment's amount (the system provider cannot capture more). Nothing owed: nothing booked, no refusal (an empty order is not
 * a payment problem). It runs before the status changes, like the card capture: a failed booking refuses the close, with why.
 *
 * Passes without booking: a payment of another role (card, cash on delivery, transfer), one already captured.
 */
export const capturePayAtStorePayment = async (
  orderId: string,
  ops: SharedCaptureOperations,
  env: NodeJS.ProcessEnv = process.env,
): Promise<PayAtStoreCaptureResult> => {
  const order = (await ops.loadPair(orderId))?.shipped;
  if (!order) return { captured: false, reason: "no_order" };
  const payment = order.payment;
  if (
    !payment ||
    resolvePaymentRole(payment.provider_id, buildProviderRoleMap(env)) !==
      "PAY_AT_STORE"
  ) {
    return { captured: false, reason: "not_pay_at_store" };
  }
  if (payment.captured > 0)
    return { captured: false, reason: "already_captured" };

  const owed = Math.min(
    order.total - (order.other_captured ?? 0),
    payment.amount,
  );
  if (!(owed > 0)) return { captured: false, reason: "nothing_owed" };

  try {
    await ops.capture(payment.id, owed);
  } catch (error) {
    const reason = errorText(error)
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 200);
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `A boltban fizetett összeg (${owed} Ft) rögzítése hibát jelzett, a rendelés állapota nem változott. A válasz: ${reason || "nincs"}. Próbáld újra a lezárást.`,
    );
  }
  return { captured: true, amount: owed };
};
