import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu",
}))
vi.mock("@lib/data/cart", () => ({ addToCart: vi.fn() }))
vi.mock("@modules/layout/components/kosar-allapot/kosar-esemeny", () => ({
  kosarValtozott: vi.fn(),
}))
vi.mock("@modules/products/components/product-preview/price", () => ({
  default: ({ price }: { price: { calculated_price: string } }) => (
    <span>{price.calculated_price}</span>
  ),
}))

import { translator } from "@lib/i18n/dictionary"

import A2Kartya from "./a2-kartya"

afterEach(cleanup)

const termek = (over: Record<string, unknown> = {}) =>
  ({
    id: "p1",
    handle: "fauna-marin-phos",
    title: "Fauna Marin Phos 0,04",
    thumbnail: "https://x.test/kep.jpg",
    images: [],
    metadata: null,
    collection: { title: "Fauna Marin" },
    variants: [
      {
        id: "v1",
        manage_inventory: true,
        allow_backorder: false,
        inventory_quantity: 4,
        calculated_price: {
          calculated_amount: 12500,
          original_amount: 12500,
          currency_code: "huf",
          calculated_price: { price_list_type: "default" },
        },
      },
    ],
    ...over,
  }) as never

/**
 * AZ A V2 KAPCSOLODO KARTYA (termekoldal 2. kor). MI PIROSIT: ha a kep levagva (cover) jelenne meg (a termekfoto egesze latszik); ha a nev, az ar, a marka, a keszlet-mondat hianyozna; ha a gomb
 * nem "Kosarba" lenne, ahol egy kattintas egyertelmu; ha tobbvaltozatos, elfogyott vagy egyedi termeken is Kosarba gomb lenne ("Megnezem" kell, a termeklapra); ha a link nem a termeklapra mutatna.
 */
describe("A2Kartya", () => {
  it("shows the whole photo, brand, name, price and the stock sentence, with the add-to-cart button", () => {
    render(
      <A2Kartya product={termek()} countryCode="hu" t={translator("hu")} />,
    )
    expect(screen.getByTestId("a2-kartya-kep").className).toContain(
      "object-contain",
    )
    expect(screen.getByTestId("a2-kartya").textContent).toContain("Fauna Marin")
    expect(screen.getByTestId("a2-kartya").textContent).toContain(
      "Fauna Marin Phos 0,04",
    )
    expect(screen.getByTestId("a2-kartya-ar").textContent).toContain("12")
    expect(screen.getByTestId("a2-kosarba").textContent).toBe("Kosárba")
    expect(screen.queryByTestId("a2-megnezem")).toBeNull()
    expect(screen.getAllByRole("link")[0].getAttribute("href")).toContain(
      "/termek/fauna-marin-phos",
    )
  })

  it("a sold-out, a unique-piece or a several-variant product gets a view link instead of the cart button", () => {
    for (const t of [
      termek({
        variants: [
          {
            id: "v1",
            manage_inventory: true,
            allow_backorder: false,
            inventory_quantity: 0,
          },
        ],
      }),
      termek({ metadata: { unique_piece: true } }),
      termek({
        variants: [
          { id: "v1", manage_inventory: false },
          { id: "v2", manage_inventory: false },
        ],
      }),
    ]) {
      cleanup()
      render(<A2Kartya product={t} countryCode="hu" t={translator("hu")} />)
      expect(screen.queryByTestId("a2-kosarba")).toBeNull()
      expect(screen.getByTestId("a2-megnezem").textContent).toBe("Megnézem")
    }
  })

  it("a product without a photo or a brand still renders", () => {
    render(
      <A2Kartya
        product={termek({ thumbnail: null, images: [], collection: null })}
        countryCode="hu"
        t={translator("hu")}
      />,
    )
    expect(screen.queryByTestId("a2-kartya-kep")).toBeNull()
    expect(screen.getByTestId("a2-kartya").textContent).toContain(
      "Fauna Marin Phos 0,04",
    )
  })
})

/**
 * AZ ELO ALLAT A V2 KARTYAJA A KAPCSOLODO SOROKBAN (acrobot 71833). MI PIROSIT: ha egy elo allat kartyajan egy kattintasos "Kosarba" allna (elo allatot a sajat lapjan vesz a vevo, az atvetel dobozzal); ha az `eloAllat` jelzo nelkul a
 * kartya valtozna (ugyanaz a termek ott tovabbra is "Kosarba").
 */
describe("A2Kartya elo allaton", () => {
  it("a live animal gets Megnézem, never the one-click add; without the flag the same product keeps its add button", () => {
    render(
      <A2Kartya
        product={termek()}
        countryCode="hu"
        t={translator("hu")}
        eloAllat
      />,
    )
    expect(screen.getByTestId("a2-megnezem").textContent).toBe("Megnézem")
    expect(screen.queryByText("Kosárba")).toBeNull()
    cleanup()
    render(
      <A2Kartya product={termek()} countryCode="hu" t={translator("hu")} />,
    )
    expect(screen.queryByTestId("a2-megnezem")).toBeNull()
    expect(screen.getByText("Kosárba")).toBeTruthy()
  })

  /**
   * A KARTYA PICASSO TERVE SZERINT (2026-12-14; Balazs 08:17: a kartyak Kosarba gombja korvonalas, a narancs csak a fo muvelet). MI PIROSIT: ha a kartya gombja ujra tomor (sotetkek) vagy narancs lenne; ha a gomb felirata
   * ujra nagybetus, ritkitott lenne; ha a kartya sarka vagy arnyeka elter a kozos kartyatol; ha a nev nem a h3 szerep ket sornyi helyet foglalo alakja (a kartya-sor ne ugraljon); ha az ar nem a szamok betujeben all.
   */
  it("the button is the outline (secondary) one, in sentence case, never the orange or a dark block; the card, name and price use the shared roles", () => {
    render(
      <A2Kartya product={termek()} countryCode="hu" t={translator("hu")} />,
    )
    const gomb = screen.getByTestId("a2-kosarba")
    expect(gomb.className).toContain("border-tk-ink")
    expect(gomb.className).toContain("bg-transparent")
    expect(gomb.className).toContain("h-[var(--touch)]")
    expect(gomb.className).not.toContain("bg-tk-accent")
    expect(gomb.className).not.toContain("bg-a2-navy")
    expect(gomb.className).not.toMatch(/uppercase|tracking-/)
    const kartya = screen.getByTestId("a2-kartya")
    expect(kartya.className).toContain("rounded-[var(--r-card)]")
    expect(kartya.className).toContain("shadow-[var(--sh-1)]")
    const nev = screen.getByText("Fauna Marin Phos 0,04")
    expect(nev.className).toContain("text-h3")
    expect(nev.className).toContain("min-h-[calc(var(--lh-h3)*2em)]")
    expect(screen.getByTestId("a2-kartya-ar").className).toContain("font-num")
    // a kozos arkomponens bekezdese oroklo (nem a sajat szurke 14 px): a token szabalyai a belso `price` elemre is kotve vannak
    expect(screen.getByTestId("a2-kartya-ar").className).toContain(
      "[&_[data-testid=price]]:![font:inherit]",
    )
    expect(screen.getByTestId("a2-kartya-ar").className).toContain(
      "text-price-card",
    )
  })

  it("the Megnezem link of a live animal or a many-variant product is the same outline button", () => {
    render(
      <A2Kartya
        product={termek()}
        countryCode="hu"
        t={translator("hu")}
        eloAllat
      />,
    )
    const link = screen.getByTestId("a2-megnezem")
    expect(link.className).toContain("border-tk-ink")
    expect(link.className).not.toMatch(/uppercase|tracking-/)
  })

  it("the name keeps two lines on desktop and three on a phone (the end of the name, the size, must not be cut off)", () => {
    render(
      <A2Kartya product={termek()} countryCode="hu" t={translator("hu")} />,
    )
    const nev = screen.getByText("Fauna Marin Phos 0,04")
    const osztalyok = nev.className.split(" ")
    expect(osztalyok).toContain("line-clamp-2")
    expect(osztalyok).toContain("max-lg:line-clamp-3")
    expect(osztalyok).toContain("min-h-[calc(var(--lh-h3)*2em)]")
    expect(osztalyok).toContain("max-lg:min-h-[calc(var(--lh-h3)*3em)]")
  })

  it("`gyorsKosar` false: never the one-click button, always the link to the product page (the no-longer-available page's suggestions)", () => {
    render(
      <A2Kartya
        product={termek()}
        countryCode="hu"
        t={translator("hu")}
        gyorsKosar={false}
      />,
    )
    expect(screen.queryByTestId("a2-kosarba")).toBeNull()
    expect(screen.getByTestId("a2-megnezem").getAttribute("href")).toContain(
      "/termek/fauna-marin-phos",
    )
  })
})
