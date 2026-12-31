import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "en-hu" }),
  usePathname: () => "/en-hu/rendeles-megtekintese",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

vi.mock("@lib/data/withdrawal", () => ({ submitWithdrawal: vi.fn() }))
vi.mock("@lib/data/problem-report", () => ({ submitProblemReport: vi.fn() }))
vi.mock("@lib/util/problem-photo-upload", () => ({
  uploadProblemPhoto: vi.fn(),
}))
vi.mock("@lib/data/guest-invoice", () => ({ requestGuestInvoice: vi.fn() }))

import type { GuestOrder } from "@lib/util/guest-order"

import GuestOrderView from "./guest-order-view"

afterEach(cleanup)

const MAGYAR_BETU = /[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]/

/*
  The English page: every sentence the page writes is English (the shop's own item and shipping
  names come from the order and stay as stored).
*/
const order: GuestOrder = {
  display_id: 1042,
  created_at: "2026-11-03T10:00:00.000Z",
  total: 15900,
  currency_code: "huf",
  payment_status: "not_paid",
  business_status: {
    status: "stocking",
    label: "Készletezés alatt",
    updated_at: "2026-11-04T08:00:00.000Z",
    history: [],
  },
  items: [],
  shipping: { method_name: "GLS", pickup_point: null, store_pickup: false },
  tracking: null,
}

describe("the guest order view in English", () => {
  it("the carrier's mark stands for a method that has no dictionary text", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...order,
            shipping: {
              method_name: "Foxpost csomagpont",
              method_name_fixed: "FOXPOST",
              pickup_point: null,
              store_pickup: false,
            },
          },
        ]}
      />,
    )
    expect(document.body.textContent).toContain("FOXPOST")
    expect(document.body.textContent).not.toContain("csomagpont")
  })

  // card acf45cd3: the method is named by its dictionary key, not by the name the order keeps
  it("the delivery method is named in English", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...order,
            shipping: {
              method_name: "GLS házhozszállítás",
              method_name_key: "checkoutShipping.modeGlsHome",
              pickup_point: null,
              store_pickup: false,
            },
          },
        ]}
      />,
    )
    expect(document.body.textContent).toContain("GLS home delivery")
    expect(document.body.textContent).not.toContain("házhozszállítás")
  })

  // 9e7194e8: the fee line's stored title is Hungarian; the list, the forms and the declarations made all name it
  it("the cash on delivery fee is named in English, in the list and in every form under it", () => {
    render(
      <GuestOrderView
        email="buyer@example.test"
        orders={[
          {
            ...order,
            live_animal: false,
            items: [
              { id: "item_salt", title: "Reef salt", quantity: 1, total: 900 },
              {
                id: "item_fee",
                title: "Utánvét kezelési díj",
                quantity: 1,
                total: 450,
                cod_fee: true,
              },
            ],
          },
        ]}
      />,
    )
    const named = () =>
      (document.body.textContent ?? "").split("Cash on delivery fee × 1")
        .length - 1
    expect(named()).toBe(1)

    fireEvent.click(screen.getByTestId("problem-open-1042"))
    expect(screen.getByTestId("problem-form-1042").textContent).toContain(
      "Cash on delivery fee × 1",
    )

    // the withdrawal form does not offer the fee at all (a1d72bd4): the goods are its only line
    fireEvent.click(screen.getByTestId("withdrawal-open-1042"))
    const offered = Array.from(
      screen.getByTestId("withdrawal-form-1042").querySelectorAll("label"),
    )
      .map((label) => label.textContent ?? "")
      .filter((text) => text.includes("×"))
    expect(offered).toEqual(["Reef salt × 1"])
    expect(document.body.textContent).not.toContain("Utánvét")
  })

  it("a declaration that names the fee line says it in English", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...order,
            items: [
              {
                id: "item_fee",
                title: "Utánvét kezelési díj",
                quantity: 1,
                total: 450,
                cod_fee: true,
              },
            ],
            withdrawals: [
              {
                id: "ordwdr_2",
                created_at: "2026-11-05T18:00:00.000Z",
                item_ids: ["item_fee"],
              },
            ],
          },
        ]}
      />,
    )
    expect(screen.getByTestId("withdrawals-1042").textContent).toContain(
      "Cash on delivery fee",
    )
    expect(document.body.textContent).not.toContain("Utánvét")
  })

  it("status, payment and tracking sentences are English", () => {
    render(<GuestOrderView orders={[order]} />)
    expect(screen.getByTestId("guest-order-status").textContent).toContain(
      "Being prepared",
    )
    expect(screen.getByTestId("guest-order-payment").textContent).toContain(
      "Awaiting payment",
    )
    for (const id of [
      "guest-order-status",
      "guest-order-payment",
      "guest-order-tracking",
    ])
      expect(screen.getByTestId(id).textContent ?? "", id).not.toMatch(
        MAGYAR_BETU,
      )
    expect(screen.getByTestId("guest-order-tracking").textContent).toContain(
      "The tracking number appears",
    )
    expect(screen.getByTestId("guest-order-1042").textContent).toContain(
      "Order #1042",
    )
    expect(screen.getByTestId("guest-order-1042").textContent).toContain(
      "Placed on: 3 Nov 2026",
    )
  })
})
