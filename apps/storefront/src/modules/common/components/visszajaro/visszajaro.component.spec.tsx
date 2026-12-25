import { cleanup, render, within } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/own-withdrawal", () => ({ submitOwnWithdrawal: vi.fn() }))
vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))

import { translator } from "@lib/i18n/dictionary"
import type { GuestOrder } from "@lib/util/guest-order"
import { visszajaroSorok, type Visszajaro } from "@lib/util/visszajaro"
import RendelesReszletek from "@modules/account/components/rendeles-reszletek"
import Rendelesek from "@modules/account/components/rendelesek"
import GuestOrderView from "@modules/guest-order/components/guest-order-view"

afterEach(cleanup)

/*
  A CALLED-OFF ORDER NAMES EVERY PART THAT GOES BACK (card e909a98d). WHAT TURNS THIS RED: a page that leaves a part, its amount or
  its state out; two pages that say it differently; the payment status' one word ("visszatérítve") standing beside the parts; the
  bank's sentence for a refund that has not been made.
*/
const resz = (
  kind: Visszajaro["kind"],
  amount: number,
  done: boolean,
): Visszajaro => ({ kind, amount, done })

const RENDELES = {
  id: "order_1",
  display_id: 340,
  status: "canceled",
  total: 0,
  currency_code: "huf",
  created_at: "2026-12-20T10:00:00.000Z",
  payment_status: "refunded",
  items: [{ id: "i1", title: "Só", quantity: 1, total: 8000, metadata: {} }],
  shipping_methods: [],
  credit_lines: [{ reference: "gift_card", amount: 3000 }],
  payment_collections: [{ payments: [{ provider_id: "pp_stripe_stripe" }] }],
}
const allapot = (refunds: Visszajaro[] | undefined, status: string) => ({
  order_id: "order_1",
  status,
  label: status,
  updated_at: "2026-12-21T10:00:00.000Z",
  gift_card: 3000,
  refunds,
})
const lapok = (refunds: Visszajaro[] | undefined, status: string) => {
  const szoveg = (elem: HTMLElement) =>
    within(elem)
      .queryAllByTestId("visszajaro")
      .map((ul) =>
        Array.from(ul.querySelectorAll("li")).map((li) =>
          (li.textContent ?? "").replace(/\s/g, " "),
        ),
      )
  const lista = render(
    <Rendelesek
      rendelesek={[RENDELES as never]}
      allapotok={[allapot(refunds, status)]}
    />,
  ).container
  const adatlap = render(
    <RendelesReszletek
      rendeles={RENDELES as never}
      allapot={allapot(refunds, status)}
    />,
  ).container
  const vendeg = render(
    <GuestOrderView
      orders={[
        {
          display_id: 340,
          created_at: null,
          total: 0,
          currency_code: "huf",
          payment_status: "refunded",
          canceled: true,
          gift_card: 3000,
          refunds,
          business_status: {
            status,
            label: status,
            updated_at: "",
            history: [],
          },
          items: [{ id: "i1", title: "Só", quantity: 1, total: 8000 }],
          shipping: null,
          tracking: null,
        } as GuestOrder,
      ]}
    />,
  ).container
  return { lista, adatlap, vendeg, szoveg }
}

const VEGYES = [resz("gift_card", 3000, true), resz("card", 5000, false)]
const VEGYES_SOROK = [
  "Visszaírtuk az ajándékkártyádra: 3 000 Ft",
  "Visszatérítjük a bankkártyádra: 5 000 Ft",
]

describe("the three pages", () => {
  it.each(["confirmed", "closed_unsuccessfully"])(
    "say the same parts, each with its amount and state (%s)",
    (status) => {
      const { lista, adatlap, vendeg, szoveg } = lapok(VEGYES, status)
      for (const lap of [lista, adatlap, vendeg]) {
        const listak = szoveg(lap)
        expect(listak.length).toBeGreaterThan(0)
        for (const sorok of listak) expect(sorok).toEqual(VEGYES_SOROK)
        // the status' one word is gone: nothing says the whole is refunded, or that all of it goes to the card
        expect(lap.textContent).not.toMatch(/visszatérítve|az összeget/i)
      }
      // the desktop summary has its own rows, from the same function
      const osszesites = within(adatlap).getByTestId("rendeles-osszesites")
      expect(osszesites.textContent?.replace(/\s/g, " ")).toContain(
        "Visszaírtuk az ajándékkártyádra3 000 FtVisszatérítjük a bankkártyádra5 000 Ft",
      )
    },
  )

  it("without the parts (an older shop, a bank card alone) the payment status speaks as before", () => {
    const { lista, adatlap, vendeg, szoveg } = lapok(undefined, "confirmed")
    for (const lap of [lista, adatlap, vendeg]) expect(szoveg(lap)).toEqual([])
    expect(lista.textContent).toContain(
      "az összeget visszaírjuk az ajándékkártyára",
    )
    expect(adatlap.textContent).toContain(
      "az összeget visszaírjuk az ajándékkártyára",
    )
    expect(
      within(vendeg).getByTestId("guest-order-payment").textContent,
    ).toContain("Az összeget visszaírjuk az ajándékkártyádra.")
  })
})

describe("the guest page's sentences beside the parts", () => {
  const BANK = "Hogy a bankod mikor írja jóvá"
  const IGERET = "visszatérítjük, 14 napon belül"

  it("a pending part keeps the 14 days, and no bank sentence for a refund not made yet", () => {
    const { vendeg } = lapok(VEGYES, "closed_unsuccessfully")
    expect(vendeg.textContent).toContain(IGERET)
    expect(vendeg.textContent).not.toContain(BANK)
  })

  it("everything back: no promise any more, and the bank sentence stands", () => {
    const { vendeg } = lapok(
      [resz("gift_card", 3000, true), resz("card", 5000, true)],
      "closed_unsuccessfully",
    )
    expect(vendeg.textContent).not.toContain(IGERET)
    expect(vendeg.textContent).toContain("A rendelés nem teljesült.")
    expect(vendeg.textContent).toContain(BANK)
  })
})

describe("the sentences", () => {
  const kinds: Visszajaro["kind"][] = [
    "gift_card",
    "card",
    "card_hold",
    "transfer",
    "other",
    "points",
  ]

  it.each(["hu", "en"] as const)(
    "every kind and state has its own words (%s)",
    (locale) => {
      const sorok = visszajaroSorok(
        kinds.flatMap((kind) => [resz(kind, 1, true), resz(kind, 1, false)]),
        translator(locale),
        "huf",
      )
      expect(new Set(sorok.map((s) => s.cimke)).size).toBe(12)
      for (const { cimke } of sorok)
        expect(cimke).not.toContain("guestOrder.refunds")
    },
  )

  it("a kind this storefront does not know names no means of payment", () => {
    expect(
      visszajaroSorok(
        [resz("voucher" as never, 700, false)],
        translator("hu"),
        "huf",
      ).map(({ cimke, ertek }) => `${cimke}: ${ertek.replace(/\s/g, " ")}`),
    ).toEqual(["Visszatérítjük: 700 Ft"])
  })

  it("points are counted in points, never in forints", () => {
    expect(
      visszajaroSorok([resz("points", 500, true)], translator("hu"), "huf"),
    ).toEqual([{ cimke: "Visszaírtuk a hűségpontjaidat", ertek: "500 pont" }])
  })
})
