import {
  assertBusinessStatusTransition,
  nextBusinessStatuses,
} from "../transitions"
import {
  ORDER_BUSINESS_STATUSES,
  ORDER_BUSINESS_STATUS_LABELS,
  OrderBusinessStatus,
} from "../types"

const admin =
  (from: OrderBusinessStatus | null, to: OrderBusinessStatus, confirmedBefore = true) => () =>
    assertBusinessStatusTransition({ from, to, actor: "admin", source: "admin", confirmedBefore })

describe("order business-status transitions", () => {
  it("allows a newly created order to enter Feldolgozásra vár", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: null,
        to: "pending_processing",
        actor: "system",
        source: "order_created",
        confirmedBefore: true,
      }),
    ).not.toThrow()
  })

  it("allows the store-pickup path from Készletezés alatt to Átvehető", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: "stocking",
        to: "ready_for_pickup",
        actor: "admin",
        source: "admin",
        confirmedBefore: true,
      }),
    ).not.toThrow()
  })

  it("rejects the forbidden Feldolgozásra vár to Megrendelés lezárva transition", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: "pending_processing",
        to: "closed",
        actor: "admin",
        source: "admin",
        confirmedBefore: true,
      }),
    ).toThrow("pending_processing cannot transition to closed")
  })

  it("allows an admin Kiszállítás to Megrendelés lezárva transition", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: "out_for_delivery",
        to: "closed",
        actor: "admin",
        source: "admin",
        confirmedBefore: true,
      }),
    ).not.toThrow()
  })

  it("allows an admin to reopen Sikertelenül lezárt rendelés into Készletezés alatt", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: "closed_unsuccessfully",
        to: "stocking",
        actor: "admin",
        source: "admin",
        confirmedBefore: true,
      }),
    ).not.toThrow()
  })

  it("rejects a transition away from Megrendelés lezárva", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: "closed",
        to: "stocking",
        actor: "admin",
        source: "admin",
        confirmedBefore: true,
      }),
    ).toThrow("closed cannot transition to stocking")
  })
})

/**
 * THE SEVENTH STATUS, Visszaigazolva (Balázs, 2026-09-03: "Keruljon fel
 * hetedikkent"). It stands between Feldolgozásra vár and Készletezés alatt.
 */
describe("the seventh business status, Visszaigazolva", () => {
  it("lists seven statuses in the shop's order, each with its Hungarian label", () => {
    expect(
      ORDER_BUSINESS_STATUSES.map((s) => ORDER_BUSINESS_STATUS_LABELS[s]),
    ).toEqual([
      "Feldolgozásra vár",
      "Visszaigazolva",
      "Készletezés alatt",
      "Kiszállítás",
      "Átvehető",
      "Megrendelés lezárva",
      "Sikertelenül lezárt rendelés",
    ])
  })

  it("lets an admin confirm an order waiting for processing", () => {
    expect(admin("pending_processing", "confirmed")).not.toThrow()
  })

  it("does not let the carrier confirm an order", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: "pending_processing",
        to: "confirmed",
        actor: "carrier",
        source: "carrier",
        confirmedBefore: true,
      }),
    ).toThrow("carrier cannot transition pending_processing to confirmed")
  })

  it("leads on to Készletezés alatt, or closes unsuccessfully", () => {
    expect(admin("confirmed", "stocking")).not.toThrow()
    expect(admin("confirmed", "closed_unsuccessfully")).not.toThrow()
  })

  // Balázs 2026-12-17: invoice and parcel done on a Visszaigazolva order, so Kiszállítás straight away (the OS's gate holds it)
  it("may go straight to Kiszállítás from Visszaigazolva, by an admin only", () => {
    expect(admin("confirmed", "out_for_delivery")).not.toThrow()
    expect(() =>
      assertBusinessStatusTransition({ from: "confirmed", to: "out_for_delivery", actor: "carrier", source: "carrier", confirmedBefore: true }),
    ).toThrow("carrier cannot transition confirmed to out_for_delivery")
  })

  it("does not skip stocking from Visszaigazolva to the pickup or the close", () => {
    expect(admin("confirmed", "ready_for_pickup")).toThrow(
      "confirmed cannot transition to ready_for_pickup",
    )
    expect(admin("confirmed", "closed")).toThrow(
      "confirmed cannot transition to closed",
    )
  })

  it("is not an entry point for a new order", () => {
    expect(() =>
      assertBusinessStatusTransition({
        from: null,
        to: "confirmed",
        actor: "system",
        source: "order_created",
        confirmedBefore: true,
      }),
    ).toThrow("Only a newly created order may enter Feldolgozásra vár")
  })

  /*
    WHAT TURNS THIS RED (card 7b11a5c8): a reopened order that was never confirmed going on without its confirming letter, or one that was
    confirmed getting a second one.
  */
  it("is where a reopened order goes back to only if it was never confirmed", () => {
    expect(admin("closed_unsuccessfully", "confirmed", false)).not.toThrow()
    expect(admin("closed_unsuccessfully", "stocking", false)).toThrow(/még nem volt visszaigazolva.*visszaigazoló levél/)
    expect(admin("closed_unsuccessfully", "stocking", true)).not.toThrow()
    expect(admin("closed_unsuccessfully", "confirmed", true)).toThrow(
      "closed_unsuccessfully cannot transition to confirmed",
    )
    expect(nextBusinessStatuses("closed_unsuccessfully", "admin", false)).toEqual(["confirmed"])
    expect(nextBusinessStatuses("closed_unsuccessfully", "admin", true)).toEqual(["stocking"])
    expect(nextBusinessStatuses("closed_unsuccessfully", "carrier", false)).toEqual([])
    // the past changes nothing anywhere else
    for (const from of ORDER_BUSINESS_STATUSES.filter((status) => status !== "closed_unsuccessfully"))
      expect(nextBusinessStatuses(from, "admin", false)).toEqual(nextBusinessStatuses(from, "admin", true))
  })

  /*
   * THE EXISTING DIRECT STEP STAYS. Whether Visszaigazolva is a mandatory
   * step is not decided; until it is, adding the status must not take an
   * existing transition away.
   */
  it("keeps the existing Feldolgozásra vár to Készletezés alatt step", () => {
    expect(admin("pending_processing", "stocking")).not.toThrow()
  })
})

/**
 * THE LIST THE OS OFFERS. What must fail: a next status the rules refuse
 * (the OS would offer a step the backend rejects), a missing allowed one, a
 * terminal status offering anything, or the carrier getting admin-only steps.
 */
describe("nextBusinessStatuses", () => {
  it("is exactly the set the rules allow, for every status and actor", () => {
    for (const from of ORDER_BUSINESS_STATUSES)
      for (const [actor, confirmedBefore] of [["admin", true], ["admin", false], ["carrier", true]] as const) {
        const allowedByRules = ORDER_BUSINESS_STATUSES.filter((to) => {
          try {
            assertBusinessStatusTransition({ from, to, actor, source: "admin", confirmedBefore })
            return true
          } catch {
            return false
          }
        })
        expect([...nextBusinessStatuses(from, actor, confirmedBefore)].sort()).toEqual(
          [...allowedByRules].sort(),
        )
      }
  })

  it("names the admin steps from Készletezés alatt, and none from Megrendelés lezárva", () => {
    expect(nextBusinessStatuses("stocking", "admin", true)).toEqual([
      "out_for_delivery",
      "ready_for_pickup",
      "closed_unsuccessfully",
    ])
    expect(nextBusinessStatuses("confirmed", "admin", true)).toEqual([
      "stocking",
      "out_for_delivery",
      "closed_unsuccessfully",
    ])
    expect(nextBusinessStatuses("closed", "admin", true)).toEqual([])
    expect(nextBusinessStatuses("stocking", "carrier", true)).toEqual([])
  })
})

/**
 * THE PAYMENT DEADLINE'S CLOSE (the lejáró zárolás plan, 2.5). What must fail:
 * the system closing an order for any other reason; the deadline closing an
 * order that already left the shop; the admin's own steps changed.
 */
describe("the system's payment-deadline close", () => {
  const close = (from: string, source = "payment_deadline") => () =>
    assertBusinessStatusTransition({
      from: from as never,
      to: "closed_unsuccessfully",
      actor: "system",
      source: source as never,
      confirmedBefore: true,
    })

  it("closes an order still in the shop, only for the payment deadline", () => {
    for (const from of ["pending_processing", "confirmed", "stocking"]) {
      expect(close(from)).not.toThrow()
      expect(close(from, "admin")).toThrow(/system cannot transition/)
    }
  })

  it("not once it left the shop or is collected", () => {
    for (const from of ["out_for_delivery", "ready_for_pickup"]) {
      expect(close(from)).toThrow(/cannot transition/)
    }
  })

  it("the system takes no other step, and the admin's list is unchanged", () => {
    expect(() =>
      assertBusinessStatusTransition({ from: "stocking", to: "out_for_delivery", actor: "system", source: "payment_deadline", confirmedBefore: true })
    ).toThrow(/system cannot transition/)
    expect(nextBusinessStatuses("stocking", "admin", true)).toEqual(["out_for_delivery", "ready_for_pickup", "closed_unsuccessfully"])
    expect(nextBusinessStatuses("stocking", "system", true)).toEqual(["closed_unsuccessfully"])
  })
})
