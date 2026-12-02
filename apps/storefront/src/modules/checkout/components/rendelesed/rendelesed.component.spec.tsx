import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { translator } from "@lib/i18n/dictionary"

vi.mock("@modules/checkout/components/discount-code", () => ({
  default: () => null,
}))
vi.mock("@modules/checkout/components/gift-card-code", () => ({
  default: () => null,
}))
vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}))

import Rendelesed from "./index"

afterEach(cleanup)

/*
  A FIZETES LEPES "RENDELESED" OSSZESITOJE (acrobot 64729, card 90c54873). A merese 2026-12-02: az AquaForest AF Power Food 20g (rendes 4 600,
  akcio 3 680 Ft) a kosarban, a penztar cim-, szallitas- es ellenorzes-lepesen athuzva + "Korabbi legalacsonyabb ar" allt, a fizetes lepes
  osszesitoje viszont csak a 3 680-at irta. MI PIROSIT: ha a sor valtozatanak metaadata ismeri a 30 napos legalacsonyabb arat, es az nagyobb
  a fizetendonel, az osszesito sorabol hianyzik az athuzott ar vagy a felirat; es a MASIK iranyban: ha nincs valodi arcsokkentes (nincs
  metaadat, vagy a referencia nem nagyobb a fizetendonel), az osszesito athuz, holott nem szabad.
*/
const t = translator("hu")

const referencia = (amount: string) =>
  JSON.stringify({
    amount,
    currency: "HUF",
    history_begins: "2026-11-05",
    complete: false,
    reduction_start: "2026-12-02",
  })

const sor = (
  id: string,
  total: number,
  quantity: number,
  metadata: Record<string, unknown> | null,
) => ({
  id,
  product_title: id,
  quantity,
  unit_price: total / quantity,
  total,
  variant: { metadata },
})

const kosar = (items: unknown[], total: number) =>
  ({
    id: "cart-1",
    currency_code: "huf",
    items,
    item_subtotal: 3680 / 1.27,
    item_tax_total: 3680 - 3680 / 1.27,
    shipping_subtotal: 3500 / 1.27,
    shipping_tax_total: 3500 - 3500 / 1.27,
    total,
  }) as never

describe("a Rendelésed összesítő sora árcsökkentésnél", () => {
  it("a valódi árcsökkentésű sor: áthúzott referencia-ár és a felirat a fizetendő mellett", () => {
    render(
      <Rendelesed
        cart={kosar(
          [
            sor("power-food", 3680, 1, {
              omnibus_lowest_price_30d: referencia("4600"),
            }),
          ],
          7180,
        )}
        t={t}
      />,
    )
    const eredeti = screen.getByTestId("rendelesed-eredeti-ar")
    expect(eredeti.textContent).toMatch(/4\s600\s+Ft/)
    expect(eredeti.className).toContain("line-through")
    expect(
      screen.getByTestId("rendelesed-referencia-felirat").textContent,
    ).toContain("Korábbi legalacsonyabb ár")
    expect(screen.getByTestId("rendelesed-tetel").textContent).toMatch(
      /3\s680\s+Ft/,
    )
  })

  it("a referencia a mennyiséggel szorzódik: 2 db esetén a sor referencia-összege áll", () => {
    render(
      <Rendelesed
        cart={kosar(
          [
            sor("power-food", 7360, 2, {
              omnibus_lowest_price_30d: referencia("4600"),
            }),
          ],
          10860,
        )}
        t={t}
      />,
    )
    expect(screen.getByTestId("rendelesed-eredeti-ar").textContent).toMatch(
      /9\s200\s+Ft/,
    )
  })

  it("nincs áthúzás, ha nincs metaadat, vagy a referencia nem nagyobb a fizetendőnél (a mért eset: ai-nero-3, referencia = fizetendő)", () => {
    render(
      <Rendelesed
        cart={kosar(
          [
            sor("metaadat-nelkul", 3680, 1, null),
            sor("egyenlo", 3680, 1, {
              omnibus_lowest_price_30d: referencia("3680"),
            }),
          ],
          10860,
        )}
        t={t}
      />,
    )
    expect(screen.queryByTestId("rendelesed-eredeti-ar")).toBeNull()
    expect(screen.queryByTestId("rendelesed-referencia-felirat")).toBeNull()
    expect(screen.getAllByTestId("rendelesed-tetel")).toHaveLength(2)
  })

  it("az összesítő végösszege nem változik: a fizetendő a kosár összege, az áthúzott ár nem számít bele", () => {
    render(
      <Rendelesed
        cart={kosar(
          [
            sor("power-food", 3680, 1, {
              omnibus_lowest_price_30d: referencia("4600"),
            }),
          ],
          7180,
        )}
        t={t}
      />,
    )
    expect(screen.getByTestId("rendelesed-fizetendo").textContent).toMatch(
      /7\s180\s+Ft/,
    )
  })
})
