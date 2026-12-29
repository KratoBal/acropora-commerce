import type {
  CapturePaymentSide,
  SharedCaptureOperations,
} from "../shared-stripe-capture";
import { captureOnTransition } from "../shared-stripe-capture";
import { capturePayAtStorePayment } from "../pay-at-store-capture";

/**
 * THE PAY-AT-STORE PAYMENT IS BOOKED AT "MEGRENDELÉS LEZÁRVA" (the click-through, B4; acrobot 76044: the order closed, the payment
 * stayed AUTHORIZED with nothing captured).
 *
 * What must fail: the close leaving a pay-at-store payment uncaptured; another role's payment (card, cash on delivery) booked here;
 * a captured one booked again; more booked than the payment's amount; a failed booking letting the close through silently.
 */
const ENV = {
  ACROPORA_PP_ONLINE_CARD: "pp_stripe_stripe",
  ACROPORA_PP_COD: "pp_acropora_cod",
  ACROPORA_PP_PAY_AT_STORE: "pp_system_default",
} as NodeJS.ProcessEnv;

const order = (
  total: number,
  payment: Partial<NonNullable<CapturePaymentSide["payment"]>> | null,
  other_captured = 0,
): CapturePaymentSide => ({
  order_id: "order_store",
  total,
  currency_code: "huf",
  other_captured,
  payment: payment && {
    id: "pay_store",
    amount: 20100,
    captured: 0,
    data: null,
    provider_id: "pp_system_default",
    ...payment,
  },
});

const opsFor = (side: CapturePaymentSide | null, fails = false) => {
  const log: string[] = [];
  const ops: SharedCaptureOperations = {
    loadPair: async () => (side ? { shipped: side, pickup: null } : null),
    setPaymentData: async () => undefined,
    capture: async (id, amount) => {
      // the capture runs in a Medusa workflow, which rethrows a plain object, not an Error
      if (fails) throw { message: "capture boom\n  at somewhere", name: "Error" };
      log.push(`capture ${id} ${amount}`);
    },
  };
  return { ops, log };
};

describe("capturePayAtStorePayment", () => {
  it("books the order's current total on the pay-at-store payment", async () => {
    const { ops, log } = opsFor(order(20100, {}));
    expect(await capturePayAtStorePayment("order_store", ops, ENV)).toEqual({
      captured: true,
      amount: 20100,
    });
    expect(log).toEqual(["capture pay_store 20100"]);
  });

  it("a dropped item makes it smaller; never more than the payment's amount; a paid difference is left out", async () => {
    const smaller = opsFor(order(15300, {}));
    await capturePayAtStorePayment("order_store", smaller.ops, ENV);
    expect(smaller.log).toEqual(["capture pay_store 15300"]);
    const bigger = opsFor(order(25000, {}));
    await capturePayAtStorePayment("order_store", bigger.ops, ENV);
    expect(bigger.log).toEqual(["capture pay_store 20100"]);
    const difference = opsFor(order(25000, {}, 4900));
    await capturePayAtStorePayment("order_store", difference.ops, ENV);
    expect(difference.log).toEqual(["capture pay_store 20100"]);
  });

  it("leaves a card, a cash-on-delivery and an already captured payment alone, and books nothing for an empty order", async () => {
    for (const provider_id of [
      "pp_stripe_stripe",
      "pp_acropora_cod",
      "pp_unknown",
    ]) {
      const { ops, log } = opsFor(order(20100, { provider_id }));
      expect(await capturePayAtStorePayment("order_store", ops, ENV)).toEqual({
        captured: false,
        reason: "not_pay_at_store",
      });
      expect(log).toEqual([]);
    }
    const captured = opsFor(order(20100, { captured: 20100 }));
    expect(
      await capturePayAtStorePayment("order_store", captured.ops, ENV),
    ).toEqual({ captured: false, reason: "already_captured" });
    const empty = opsFor(order(0, {}));
    expect(
      await capturePayAtStorePayment("order_store", empty.ops, ENV),
    ).toEqual({ captured: false, reason: "nothing_owed" });
    expect([...captured.log, ...empty.log]).toEqual([]);
    expect(
      await capturePayAtStorePayment(
        "order_store",
        opsFor(order(20100, null)).ops,
        ENV,
      ),
    ).toEqual({
      captured: false,
      reason: "not_pay_at_store",
    });
  });

  it("a failed booking refuses with a sentence that names the amount and keeps the status", async () => {
    const { ops } = opsFor(order(20100, {}), true);
    await expect(
      capturePayAtStorePayment("order_store", ops, ENV),
    ).rejects.toThrow(
      "A boltban fizetett összeg (20100 Ft) rögzítése hibát jelzett, a rendelés állapota nem változott. A válasz: capture boom at somewhere.",
    );
  });
});

describe("captureOnTransition at the close, pay at store", () => {
  const previous = process.env.ACROPORA_PP_PAY_AT_STORE;
  beforeAll(() => {
    process.env.ACROPORA_PP_PAY_AT_STORE = "pp_system_default";
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.ACROPORA_PP_PAY_AT_STORE;
    else process.env.ACROPORA_PP_PAY_AT_STORE = previous;
  });

  it("Megrendelés lezárva books the pay-at-store payment after the rules; Átvehető books nothing", async () => {
    const closing = opsFor(order(20100, {}));
    expect(
      await captureOnTransition(
        { order_id: "order_store", to: "closed" },
        closing.ops,
        async () => undefined,
      ),
    ).toEqual({
      captured: true,
      amount: 20100,
    });
    expect(closing.log).toEqual(["capture pay_store 20100"]);
    const ready = opsFor(order(20100, {}));
    expect(
      await captureOnTransition(
        { order_id: "order_store", to: "ready_for_pickup" },
        ready.ops,
        async () => undefined,
      ),
    ).toBeNull();
    expect(ready.log).toEqual([]);
    const refused = opsFor(order(20100, {}));
    await expect(
      captureOnTransition(
        { order_id: "order_store", to: "closed" },
        refused.ops,
        async () => {
          throw new Error("ready_for_pickup cannot transition to closed");
        },
      ),
    ).rejects.toThrow("cannot transition");
    expect(refused.log).toEqual([]);
  });
});
