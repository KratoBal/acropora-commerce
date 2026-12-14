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

  /** A KARTYA A KOZOS KARTYA SZEROLEI (Picasso 72199: egy oldalon ne legyen ket stilus): doboz, a nev a h3 szerep, ket sorra vagva, az ar a kartya-ar token. MI PIROSIT: ha a kartya doboz nelkuli maradna; ha a nev a regi 14 px lenne; ha az ar a regi szurke 14 px maradna. */
  it("is the shared card box, the name the h3 role (two lines), the price the card-price token", () => {
    render(<UjTermekKartya product={termek()} />)
    const kartya = screen.getByTestId("uj-termek-kartya")
    expect(kartya.className).toContain("bg-tk-surface")
    expect(kartya.className).toContain("overflow-hidden")
    const cim = screen.getByTestId("product-title")
    expect(cim.className).toContain("text-h3")
    expect(cim.className).toContain("line-clamp-2")
    const ar = screen.getByTestId("uj-termek-kartya-ar")
    expect(ar.className).toContain("font-num")
    expect(ar.className).toContain("text-price-card")
  })

  /** A KEP ALT-JA URES: A NEVET A KARTYA CIME MONDJA (barracuda 72214), kulonben a felolvaso ketszer hallja. MI PIROSIT: ha a kep ujra a termek nevet kapna alt-kent. */
  it("the photo's alt is empty: the card's title names the link, the reader does not hear it twice", () => {
    render(<UjTermekKartya product={termek()} />)
    expect(screen.getByTestId("uj-termek-kep").getAttribute("alt")).toBe("")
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
