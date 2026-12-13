import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
vi.mock("next/image", () => ({
  default: ({
    fill: _fill,
    priority: _priority,
    quality: _quality,
    ...rest
  }: Record<string, unknown>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      {...(rest as React.ImgHTMLAttributes<HTMLImageElement>)}
      alt={String(rest.alt ?? "")}
    />
  ),
}))
vi.mock("@modules/products/components/product-preview/price", () => ({
  default: ({ price }: { price: { calculated_price: string } }) => (
    <span data-testid="price">{price.calculated_price}</span>
  ),
}))

import UjTermekKartya from "./index"

afterEach(cleanup)

const termek = (over: Record<string, unknown> = {}) =>
  ({
    id: "p1",
    handle: "joes-mango-garden",
    title: "Joe's Mango Garden",
    thumbnail: "https://x.test/kep.jpg",
    images: [],
    metadata: null,
    variants: [
      {
        id: "v1",
        calculated_price: {
          calculated_amount: 24000,
          original_amount: 24000,
          currency_code: "huf",
          calculated_price: { price_list_type: "default" },
        },
      },
    ],
    ...over,
  }) as never

/**
 * AZ A V2 "MOST ERKEZETT" KARTYA (acrobot 71423: a kep tolti ki a teruletet). MI PIROSIT: ha a kep `contain` maradna (feher sav a kep alatt); ha a kepterulet nem 4:3; ha a nev vagy az ar
 * hianyozna; ha a termek-lapra mutato link elveszne; ha kep nelkuli termek hibat dobna; ha az egyedi darab jelvenye eltunne.
 */
describe("UjTermekKartya", () => {
  it("the photo fills the whole 4:3 image area (cover, never contain), with the name and price below", () => {
    const { container } = render(<UjTermekKartya product={termek()} />)
    const kep = screen.getByTestId("uj-termek-kep")
    expect(kep.className).toContain("object-cover")
    expect(kep.className).not.toContain("object-contain")
    expect(container.querySelector(".aspect-\\[4\\/3\\]")).not.toBeNull()
    expect(screen.getByTestId("product-title").textContent).toBe(
      "Joe's Mango Garden",
    )
    expect(screen.getByTestId("price").textContent).toContain("24")
    expect(
      screen.getByTestId("uj-termek-kartya").getAttribute("href"),
    ).toContain("/termek/joes-mango-garden")
  })

  it("a product without a photo still renders its name and link, with no broken image", () => {
    render(<UjTermekKartya product={termek({ thumbnail: null, images: [] })} />)
    expect(screen.queryByTestId("uj-termek-kep")).toBeNull()
    expect(screen.getByTestId("product-title")).toBeTruthy()
  })

  it("a unique piece carries its badge", () => {
    render(
      <UjTermekKartya product={termek({ metadata: { unique_piece: true } })} />,
    )
    expect(document.body.textContent).toMatch(/egyedi/i)
  })
})
