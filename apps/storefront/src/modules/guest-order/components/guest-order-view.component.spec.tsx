import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import type { GuestOrder } from "@lib/util/guest-order"

import GuestOrderView from "./guest-order-view"

afterEach(cleanup)

/*
  WHAT TURNS THIS RED (V1.1). A tracking button without a link the carrier gave (a link the shop built);
  a number shown without the carrier; the "no number yet" sentence missing; a store pickup block with
  tracking lines; the split notice for one order; the pickup block before the delivery block; a
  payment line for a state that has none; money not in grouped forints.
*/
const base: GuestOrder = {
  display_id: 1042,
  created_at: "2026-11-03T10:00:00.000Z",
  total: 15900,
  currency_code: "huf",
  payment_status: "captured",
  business_status: {
    status: "out_for_delivery",
    label: "Kiszállítás",
    updated_at: "2026-11-04T08:00:00.000Z",
    history: [],
  },
  items: [
    { id: "item_1", title: "Reef Pump (Nagy)", quantity: 2, total: 12000 },
  ],
  shipping: {
    method_name: "Foxpost csomagpont",
    pickup_point: { name: "Pont 1", address: "1011 Budapest, Fő u. 1." },
    store_pickup: false,
  },
  tracking: {
    carrier: "foxpost",
    number: "CLFOX0123456789",
    url: "https://carrier.example/t/1",
  },
}

describe("a single order", () => {
  it("shows the status, the payment, the lines, the total and the tracking with the carrier's own link", () => {
    render(<GuestOrderView orders={[base]} />)
    const block = screen.getByTestId("guest-order-1042")
    expect(block.textContent).toContain("Rendelés #1042")
    expect(screen.getByTestId("guest-order-status").textContent).toContain(
      "Úton van",
    )
    expect(screen.getByTestId("guest-order-status").textContent).toContain(
      "A csomagot átvette a futárszolgálat.",
    )
    expect(screen.getByTestId("guest-order-payment").textContent).toContain(
      "Kifizetve",
    )
    expect(block.textContent).toContain("Reef Pump (Nagy) × 2")
    expect(screen.getByTestId("guest-order-total").textContent).toMatch(
      /^15\s900\sFt$/,
    )
    const tracking =
      screen.getByTestId("guest-order-tracking").textContent ?? ""
    expect(tracking).toContain("Szállító: Foxpost")
    expect(tracking).toContain("Csomagszám: CLFOX0123456789")
    expect(tracking).toContain("Átvételi pont: Pont 1, 1011 Budapest, Fő u. 1.")
    const link = screen.getByTestId(
      "guest-order-tracking-link",
    ) as HTMLAnchorElement
    expect(link.href).toBe("https://carrier.example/t/1")
    expect(link.rel).toContain("noopener")
  })

  it("no split notice for a single order", () => {
    render(<GuestOrderView orders={[base]} />)
    expect(screen.queryByTestId("guest-order-split")).toBeNull()
  })

  it("a number without a link: the number and the sentence, no button", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            tracking: { carrier: "gls", number: "99887766", url: null },
          },
        ]}
      />,
    )
    const tracking =
      screen.getByTestId("guest-order-tracking").textContent ?? ""
    expect(tracking).toContain("Csomagszám: 99887766")
    expect(tracking).toContain("A követés most nem érhető el.")
    expect(screen.queryByTestId("guest-order-tracking-link")).toBeNull()
  })

  it("a link that is not https is not drawn (only the number)", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            tracking: {
              carrier: "gls",
              number: "1",
              url: "http://carrier.example/t",
            },
          },
        ]}
      />,
    )
    expect(screen.queryByTestId("guest-order-tracking-link")).toBeNull()
    expect(screen.getByTestId("guest-order-tracking").textContent).toContain(
      "A követés most nem érhető el.",
    )
  })

  it("no number yet: the sentence that says when it appears", () => {
    render(<GuestOrderView orders={[{ ...base, tracking: null }]} />)
    expect(screen.getByTestId("guest-order-tracking").textContent).toContain(
      "A csomagszám akkor jelenik meg, amikor a futár átvette a csomagot.",
    )
    expect(screen.queryByTestId("guest-order-tracking-link")).toBeNull()
  })

  it("a payment state without a line draws no payment block; an unknown status code shows the backend's label", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            payment_status: "requires_action",
            business_status: {
              status: "newcode",
              label: "Új állapot",
              updated_at: "2026-11-04T08:00:00.000Z",
              history: [],
            },
          },
        ]}
      />,
    )
    expect(screen.queryByTestId("guest-order-payment")).toBeNull()
    expect(screen.getByTestId("guest-order-status").textContent).toContain(
      "Új állapot",
    )
  })

  it("an unpaid order says what happens to a bank transfer, without a placeholder (murena's sheet, item 3, variant b)", () => {
    render(
      <GuestOrderView orders={[{ ...base, payment_status: "not_paid" }]} />,
    )
    const text = screen.getByTestId("guest-order-payment").textContent ?? ""
    expect(text).toContain("Előre utalásnál")
    expect(text).toContain("felvesszük veled a kapcsolatot")
    expect(text).not.toMatch(/KITÖLTENDŐ/)
  })

  it("the waiting line by the payment method: the link's own rule for a card order paid by the link, none for cash on delivery", () => {
    const { unmount } = render(
      <GuestOrderView
        orders={[
          { ...base, payment_status: "not_paid", payment_kind: "card_link" },
        ]}
      />,
    )
    const text = screen.getByTestId("guest-order-payment").textContent ?? ""
    expect(text).toContain("Fizetésre vár")
    expect(text).toContain("6 napig")
    expect(text).not.toContain("Előre utalásnál")
    unmount()
    render(
      <GuestOrderView
        orders={[{ ...base, payment_status: "awaiting", payment_kind: "cod" }]}
      />,
    )
    expect(screen.queryByTestId("guest-order-payment")).toBeNull()
  })
})

/*
  AN ADVANCE BY TRANSFER (card d31a66a3, 2b; acrobot 61267). MI PIROSÍT: a partly paid transfer order says "Kifizetve" (or
  "részben kifizetve") instead of "Előleg beérkezett"; the balance is missing or not the shop's; a balance line shows "0" or a
  placeholder when the shop sent none.
*/
describe("an advance received by transfer", () => {
  it("says Előleg beérkezett, with the balance under it", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            payment_status: "partially_captured",
            payment_kind: "transfer",
            outstanding: 2880,
          },
        ]}
      />,
    )
    const text = screen.getByTestId("guest-order-payment").textContent ?? ""
    expect(text).toContain("Előleg beérkezett")
    expect(text).not.toContain("Kifizetve")
    expect(screen.getByTestId("guest-order-outstanding").textContent).toMatch(
      /^Hátralék: 2\s?880\sFt$/,
    )
  })

  // acrobot 63071: the number the OS's bank pairing looks for on the balance's transfer; without it, no sentence and no placeholder
  it("under the balance: the number to name on its transfer, and nothing when the shop sent none", () => {
    const { unmount } = render(
      <GuestOrderView
        orders={[
          {
            ...base,
            payment_status: "partially_captured",
            payment_kind: "transfer",
            outstanding: 2880,
            balance_reference: "D-CRPR-7",
          },
        ]}
      />,
    )
    expect(
      screen.getByTestId("guest-order-balance-reference").textContent,
    ).toBe("Kérjük, utaláskor a közleménybe írd be ezt a számot: D-CRPR-7")
    unmount()

    for (const balance_reference of [null, undefined]) {
      const { unmount: again } = render(
        <GuestOrderView
          orders={[
            {
              ...base,
              payment_status: "partially_captured",
              payment_kind: "transfer",
              outstanding: 2880,
              balance_reference,
            },
          ]}
        />,
      )
      expect(screen.queryByTestId("guest-order-balance-reference")).toBeNull()
      const text = screen.getByTestId("guest-order-payment").textContent ?? ""
      expect(text).not.toContain("proformaNumber")
      expect(text).not.toContain("közleménybe")
      again()
    }
  })

  it("without the balance from the shop: the label stands, and no balance line", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            payment_status: "partially_captured",
            payment_kind: "transfer",
          },
        ]}
      />,
    )
    expect(screen.getByTestId("guest-order-payment").textContent).toContain(
      "Előleg beérkezett",
    )
    expect(screen.queryByTestId("guest-order-outstanding")).toBeNull()
  })
})

describe("a released card hold, as the shop really has it", () => {
  it("every collection canceled and the kind card_released: the released hold's sentence, no link and no deadline (barracuda on #891 v2)", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            payment_status: "canceled",
            payment_kind: "card_released",
          },
        ]}
      />,
    )
    const text = screen.getByTestId("guest-order-payment").textContent ?? ""
    expect(text).toContain("feloldottuk")
    expect(text).not.toContain("6 napig")
    expect(text).not.toContain("lezárjuk")
  })
})

describe("a szállítási mód neve a magyar vendég-lapon", () => {
  // card acf45cd3: the key is for the other languages; the Hungarian page keeps the shop's own name, like the account
  it("a bolt saját neve áll, akkor is, ha kulcs is jön", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            shipping: {
              method_name: "Bolti átvétel",
              method_name_key: "checkoutShipping.storePickup",
              pickup_point: null,
              store_pickup: true,
            },
          },
        ]}
      />,
    )
    expect(document.body.textContent).toContain("Bolti átvétel")
    expect(document.body.textContent).not.toContain("Átvétel üzletben")
  })
})

describe("a mixed cart's two orders", () => {
  const pickup: GuestOrder = {
    ...base,
    display_id: 1041,
    tracking: null,
    shipping: {
      method_name: "Bolti átvétel",
      pickup_point: null,
      store_pickup: true,
    },
    business_status: {
      status: "ready_for_pickup",
      label: "Átvehető",
      updated_at: "2026-11-04T08:00:00.000Z",
      history: [],
    },
  }

  it("one notice, the delivery block first with its own heading, the pickup block after", () => {
    render(<GuestOrderView orders={[pickup, base]} />)
    expect(screen.getByTestId("guest-order-split").textContent).toContain(
      "két rendelésből áll",
    )
    const view = screen.getByTestId("guest-order-view")
    const blocks = Array.from(view.querySelectorAll("section")).map(
      (section) => section.textContent ?? "",
    )
    expect(blocks).toHaveLength(2)
    expect(blocks[0]).toContain("Kiszállítandó termékek")
    expect(blocks[0]).toContain("Rendelés #1042")
    expect(blocks[1]).toContain("Élő állatok, átvétel a boltban")
    expect(blocks[1]).toContain("Rendelés #1041")
  })

  // seen on the test shop (#326, 2026-12-25): "élő állatokat a boltban veheted át" above the pickup order that was closed
  it("no notice once either half is called off; the two blocks keep their headings", () => {
    for (const orders of [
      [{ ...pickup, canceled: true }, base],
      [pickup, { ...base, canceled: true }],
    ]) {
      cleanup()
      render(<GuestOrderView orders={orders} />)
      expect(screen.queryByTestId("guest-order-split")).toBeNull()
      expect(screen.getByTestId("guest-order-view").textContent).toContain(
        "Élő állatok, átvétel a boltban",
      )
    }
  })

  it("the store pickup block has no carrier, number or tracking sentence", () => {
    render(<GuestOrderView orders={[pickup, base]} />)
    const text = screen.getByTestId("guest-order-1041").textContent ?? ""
    expect(text).not.toContain("Szállító:")
    expect(text).not.toContain("Csomagszám")
    expect(text).not.toContain("csomagszám")
    expect(text).toContain("A rendelésed átvehető.")
  })
})

describe("the problem button", () => {
  it("is drawn only with the address the orders were opened with, and opens the form of THAT order", () => {
    const { rerender } = render(<GuestOrderView orders={[base]} />)
    expect(screen.queryByTestId("problem-open-1042")).toBeNull()
    rerender(<GuestOrderView orders={[base]} email="vevo@example.hu" />)
    fireEvent.click(screen.getByTestId("problem-open-1042"))
    expect(screen.getByTestId("problem-form-1042")).toBeTruthy()
    expect(screen.queryByTestId("problem-open-1042")).toBeNull()
  })

  it("is not drawn for an order with no lines", () => {
    render(
      <GuestOrderView
        orders={[{ ...base, items: [] }]}
        email="vevo@example.hu"
      />,
    )
    expect(screen.queryByTestId("problem-open-1042")).toBeNull()
  })

  it("lists the problem reports the order already has, with the case reference and a two-step state", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...base,
            problem_reports: [
              {
                id: "ordprb_01A",
                kind: "item_damaged",
                created_at: "2026-11-04T10:00:00.000Z",
                stage: "received",
              },
              {
                id: "ordprb_01B",
                kind: "animal_dead",
                created_at: "2026-11-05T10:00:00.000Z",
                stage: "in_progress",
              },
            ],
          },
        ]}
      />,
    )
    const list = screen.getByTestId("problem-reports-1042")
    expect(list.textContent).toContain("Már leadott bejelentéseid")
    expect(list.textContent).toContain("A termék sérült vagy hibás")
    expect(list.textContent).toContain("Ügy azonosítója: ordprb_01A")
    expect(list.textContent).toContain("Beérkezett")
    expect(list.textContent).toContain("Az állat elpusztult")
    expect(list.textContent).toContain("Átvette a csapatunk")
  })

  it("draws no report list for an order without reports, or from an answer that has no such field", () => {
    render(<GuestOrderView orders={[base]} />)
    expect(screen.queryByTestId("problem-reports-1042")).toBeNull()
    cleanup()
    render(<GuestOrderView orders={[{ ...base, problem_reports: [] }]} />)
    expect(screen.queryByTestId("problem-reports-1042")).toBeNull()
  })
})

/*
  A SOROK KIADJAK A VEGOSSZEGET. PIROS, ha a szallitas ara, a kupon vagy a kartya sora hianyzik, ha a kupon sora mellett a
  tetel mar csokkentve all (ketszer vonodna le), vagy ha a kartyaval fizetett, lemondott rendeles "kifizetve"-t mond.
*/
describe("the money rows of an order", () => {
  const rows = () =>
    screen
      .getAllByRole("listitem")
      .map((li) => (li.textContent ?? "").replace(/\s/g, " "))
  const paid: GuestOrder = {
    ...base,
    total: 0,
    discount: 800,
    gift_card: 10700,
    items: [
      {
        id: "item_1",
        title: "Haleledel",
        quantity: 1,
        total: 7200,
        original_total: 8000,
      },
    ],
    shipping: { ...base.shipping!, amount: 3500 },
  }

  it("the line at its price before the coupon, the shipping's price, the coupon and the card", () => {
    render(<GuestOrderView orders={[paid]} />)
    expect(rows()).toEqual(
      expect.arrayContaining([
        "Haleledel × 18 000 Ft",
        "Szállítás: Foxpost csomagpont3 500 Ft",
        "Kedvezmény-800 Ft",
        "Ajándékkártya-10 700 Ft",
        "Végösszeg0 Ft",
      ]),
    )
  })

  // the shapes the shop really answers for a canceled gift card order (backend guest-order-money.unit.spec.ts): no
  // collection at all reads not_paid, a 0 Ft collection reads canceled, both with the order's own canceled flag
  it("a canceled gift card order says where the money goes, whatever its payment status reads", () => {
    for (const payment_status of ["not_paid", "canceled"]) {
      cleanup()
      render(
        <GuestOrderView
          orders={[
            {
              ...paid,
              payment_status,
              canceled: true,
              business_status: {
                ...base.business_status!,
                status: "stocking",
              },
            },
          ]}
        />,
      )
      expect(screen.getByTestId("guest-order-payment").textContent).toContain(
        "Az összeget visszaírjuk az ajándékkártyádra.",
      )
    }
  })
})

// kártya f1e2f861: a 100%-os kupon (teszt bolt, #336) vagy pont fedezte, lemondott rendelés
describe("a called-off order nothing was paid on", () => {
  const unpaid: GuestOrder = {
    ...base,
    total: 0,
    discount: 8000,
    canceled: true,
    payment_status: "captured",
    business_status: {
      status: "closed_unsuccessfully",
      label: "Sikertelenül lezárt",
      updated_at: "2026-12-25T07:40:00.000Z",
      history: [],
    },
    items: [{ id: "item_1", title: "Haleledel", quantity: 1, total: 0 }],
    shipping: { ...base.shipping!, amount: 0 },
  }

  it("reads Lemondva, with no payment line and no word about a refund", () => {
    render(<GuestOrderView orders={[unpaid]} />)
    const status = screen.getByTestId("guest-order-status").textContent ?? ""
    expect(status).toContain("Lemondva")
    expect(status).not.toContain("visszatérítjük")
    expect(screen.queryByTestId("guest-order-payment")).toBeNull()
  })

  it("a paid order the cancel zeroed keeps its own words", () => {
    render(
      <GuestOrderView
        orders={[
          {
            ...unpaid,
            discount: undefined,
            items: [{ id: "i", title: "Haleledel", quantity: 1, total: 8000 }],
          },
        ]}
      />,
    )
    const status = screen.getByTestId("guest-order-status").textContent ?? ""
    expect(status).toContain("visszatérítjük")
  })
})

/*
  A CALLED-OFF ORDER SAYS ONLY WHAT IS TRUE OF IT (card 73146abe; seen on the test shop, 2026-12-25). WHAT TURNS THIS RED: money
  promised back that was never taken; "Végösszeg 0 Ft" under rows that say otherwise; a parcel number promised for a parcel that
  will not be sent; "Megkaptuk a rendelésedet" on an order that is cancelled.
*/
describe("a called-off order", () => {
  const status = (code: string, label: string) => ({
    status: code,
    label,
    updated_at: "2026-12-25T08:00:00.000Z",
    history: [],
  })
  const off: GuestOrder = {
    ...base,
    canceled: true,
    total: 0,
    tracking: null,
    payment_status: "canceled",
    payment_kind: "card",
    business_status: status("closed_unsuccessfully", "Sikertelenül lezárt"),
    items: [{ id: "item_1", title: "Kő", quantity: 1, total: 8000 }],
    shipping: { ...base.shipping!, amount: 9999 },
  }
  const show = (over: Partial<GuestOrder> = {}) => {
    cleanup()
    render(<GuestOrderView orders={[{ ...off, ...over }]} />)
    const text = (id: string) =>
      (screen.getByTestId(id).textContent ?? "").replace(/\s/g, " ")
    return {
      status: text("guest-order-status"),
      total: text("guest-order-total"),
      page: text("guest-order-1042"),
    }
  }

  it("a card that was never charged: no money is promised back", () => {
    const page = show()
    expect(page.status).toContain("Sikertelenül lezárt")
    expect(page.status).toContain("A rendelés nem teljesült.")
    expect(page.page).not.toContain("visszatérítjük")
  })

  it("a pickup half whose money is its shipped order's: it cannot tell, and says so", () => {
    expect(show({ payment_on_shipped_order: true }).status).toContain(
      "Ha már fizettél rá, a pénzedet visszakapod.",
    )
    expect(show().status).not.toContain("Ha már fizettél")
  })

  it("money still to go back is promised, whether a part or the payment status says it", () => {
    const transfer = { kind: "transfer", amount: 17999 } as const
    for (const over of [
      { refunds: [{ ...transfer, done: false }] },
      { payment_status: "captured" },
      // the gift card's ledger could not be read: the shop sent no parts
      { payment_status: "not_paid", gift_card: 3000 },
    ])
      expect(show(over).status).toContain("visszatérítjük, 14 napon belül")
    for (const over of [
      { refunds: [{ ...transfer, done: true }] },
      { payment_status: "refunded" },
      { payment_status: "not_paid", payment_kind: "cod" as const },
      {
        refunds: [
          { kind: "points" as const, amount: 500, done: false },
          { kind: "card_hold" as const, amount: 9000, done: false },
        ],
      },
    ])
      expect(show(over).status).not.toContain("visszatérítjük")
  })

  it("the total is its rows', less the card and the points; the shop's own on an order that was not cancelled", () => {
    expect(show().total).toBe("17 999 Ft")
    expect(show({ gift_card: 3000, points_credit: 499 }).total).toBe(
      "14 500 Ft",
    )
    expect(show({ canceled: false, total: 17000 }).total).toBe("17 000 Ft")
  })

  it("money given back has its own row on a standing order, none on a canceled one", () => {
    expect(
      show({ canceled: false, total: 15499, refunded: 2500 }).page,
    ).toContain("Visszatérítve-2 500 Ft")
    expect(show({ refunded: 2500 }).page).not.toContain("Visszatérítve-")
  })

  it("no parcel number is promised; one that was given stays", () => {
    expect(show().page).not.toContain("csomagszám akkor")
    expect(show({ canceled: false }).page).not.toContain("csomagszám akkor")
    expect(show({ tracking: base.tracking }).page).toContain("CLFOX0123456789")
  })

  it("cancelled while its status was left behind: Lemondva, not Beérkezett", () => {
    const page = show({
      business_status: status("pending_processing", "Feldolgozásra vár"),
    })
    expect(page.status).toContain("Lemondva")
    expect(page.page).not.toContain("Megkaptuk")
  })
})
