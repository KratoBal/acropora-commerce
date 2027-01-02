import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const shippingLinesOfClass = vi.hoisted(() => vi.fn())
vi.mock("server-only", () => ({}))
vi.mock("@lib/data/product-shipping", () => ({ shippingLinesOfClass }))
vi.mock("@lib/data/kezdolap-tartalom", () => ({
  kezdolapTartalom: vi.fn(async () => null),
}))
vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode
    href: string
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

import Footer from "./index"
import type { LablecAdat } from "./lablec-adat"
import { LablecKeret } from "./lablec-keret"

const LABLEC: LablecAdat = {
  bemutatkozo: null,
  oszlopok: [],
  kozossegi: [],
  alsoSor: null,
  hirlevel: null,
}

const sor = (role: string) => ({ role, amount_huf: 1990, free_from_huf: null })

const sorrend = () =>
  Array.from(screen.getByTestId("lablec-logosor").children).map(
    (li) => li.querySelector("img")?.getAttribute("alt") ?? li.textContent,
  )

describe("az MPL a lábléc logósorában", () => {
  afterEach(cleanup)

  it("a futárok között, a GLS után áll, ha a bolt kínálja", () => {
    render(<LablecKeret lablec={LABLEC} mpl />)
    expect(sorrend().slice(0, 4)).toEqual([
      "FOXPOST – Packeta Group",
      "GLS",
      "MPL",
      "Stripe",
    ])
  })

  it("nélküle (és az OS előnézetében) nem áll ott", () => {
    render(<LablecKeret lablec={LABLEC} />)
    expect(screen.queryByTestId("lablec-mpl")).toBeNull()
  })

  it.each([
    ["kínált MPL sor", [sor("GLS_NORMAL"), sor("MPL_LOCKER")], true],
    ["MPL sor nélkül", [sor("GLS_NORMAL"), sor("FOXPOST")], false],
    ["válasz nélkül", null, false],
  ])("a bolt lábléce a kínálatból dönt: %s", async (_nev, sorok, vart) => {
    shippingLinesOfClass.mockResolvedValueOnce(sorok)
    const lap = await Footer({ countryCode: "hu" })
    expect(shippingLinesOfClass).toHaveBeenLastCalledWith("NORMAL")
    expect(lap.props.mpl).toBe(vart)
  })
})
