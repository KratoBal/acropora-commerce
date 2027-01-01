import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { translator } from "@lib/i18n/dictionary"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
vi.mock("@modules/checkout/components/discount-code", () => ({
  default: () => null,
}))
vi.mock("@modules/checkout/components/gift-card-code", () => ({
  default: () => null,
}))
vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({
    children,
    href,
    ...props
  }: {
    children: React.ReactNode
    href?: string
    "data-testid"?: string
    className?: string
  }) => (
    <a
      href={href}
      data-testid={props["data-testid"]}
      className={props.className}
    >
      {children}
    </a>
  ),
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
  // a SOR sajat masolata (csak akcios ar mellett keszul); a valtozat elo metaadata nem szamit
  metadata,
  variant: { metadata: null },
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

  it("a változaton álló kulcs önmagában nem húz át: a sor másolata nélkül (akció nincs) csak a fizetendő ár áll", () => {
    render(
      <Rendelesed
        cart={kosar(
          [
            {
              ...sor("power-food", 3680, 1, null),
              variant: {
                metadata: { omnibus_lowest_price_30d: referencia("4600") },
              },
            },
          ],
          7180,
        )}
        t={t}
      />,
    )
    expect(screen.queryByTestId("rendelesed-eredeti-ar")).toBeNull()
    expect(screen.queryByTestId("rendelesed-referencia-felirat")).toBeNull()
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

/*
  A VISSZA-LINK (fc2b3d19, S4): csak ajándékkártyás kosárnál nincs szállítási lépés, a link a cím lépésére visz. MI PIROSÍT: a
  kártya-kosár a (nem létező) szállítási lépésre küld, vagy az árus kosár linkje elmozdul.
*/
describe("a Rendelésed vissza-linkje", () => {
  it("a kártya-kosárnál a címre, az árus kosárnál a szállításra", () => {
    // a jel a SOR sajat metaadata (S1), nem a valtozate
    const kartya = {
      ...sor("ajandekkartya", 10000, 1, null),
      metadata: { acropora_line_item_kind: "gift_card" },
    }
    render(<Rendelesed cart={kosar([kartya], 10000)} t={t} />)
    expect(screen.getByTestId("vissza-az-adatokhoz").getAttribute("href")).toBe(
      "/checkout?step=address",
    )
    cleanup()
    render(<Rendelesed cart={kosar([sor("aru", 3680, 1, null)], 7180)} t={t} />)
    expect(screen.getByTestId("vissza-az-adatokhoz").getAttribute("href")).toBe(
      "/checkout?step=delivery",
    )
  })
})

/*
  AZ UTÁNVÉT KEZELÉSI DÍJA NEM TÉTEL (Balázs, 2026-12-14, 0a1b0ee6). Mérve a teszt kirakaton 2026-12-14 20:4x: a fizetés lépés összesítője a
  díjat a tételek között sorolta, és a „Termékek” sorban 1 650 Ft állt egy 1 200 Ft-os termékre. MI PIROSÍT: a díj-sor a tétel-listában
  áll, a „Termékek” a díjat is tartalmazza, vagy a díj külön sora hiányzik; és a MÁSIK irányban: díj nélküli kosárnál megjelenik a díj sora.
*/
describe("a Rendelésed az utánvét díjával", () => {
  const dijKosar = (dij: number) =>
    ({
      id: "cart-cod",
      currency_code: "huf",
      items: [
        sor("DUPLA MARIN BASIC OCEAN SEA SALT", 1200, 1, null),
        ...(dij
          ? [
              {
                ...sor("Utánvét kezelési díj", dij, 1, null),
                metadata: {
                  acropora_line_item_kind: "fee",
                  fee_type: "cash_on_delivery",
                },
              },
            ]
          : []),
      ],
      item_subtotal: (1200 + dij) / 1.27,
      item_tax_total: 1200 + dij - (1200 + dij) / 1.27,
      shipping_subtotal: 1150 / 1.27,
      shipping_tax_total: 1150 - 1150 / 1.27,
      total: 1200 + dij + 1150,
    }) as never
  const termekekSor = () =>
    screen.getByText("Termékek").parentElement?.querySelector("dd")?.textContent

  it("a díj nincs a tételek között, a Termékek a termék ára, a díj külön sor, a fizetendő a teljes összeg", () => {
    render(<Rendelesed cart={dijKosar(450)} t={t} />)
    const tetelek = screen.getAllByTestId("rendelesed-tetel")
    expect(tetelek).toHaveLength(1)
    expect(tetelek[0].textContent).not.toContain("Utánvét")
    expect(termekekSor()?.replace(/\s/g, "")).toBe("1200Ft")
    expect(
      screen.getByTestId("rendelesed-termekek").getAttribute("data-value"),
    ).toBe("1200")
    const dij = screen.getByTestId("rendelesed-utanvet-dij")
    expect(dij.getAttribute("data-value")).toBe("450")
    expect(dij.parentElement?.textContent).toContain("Utánvét kezelési díj")
    expect(
      screen
        .getByTestId("rendelesed-fizetendo")
        .textContent?.replace(/\s/g, ""),
    ).toBe("2800Ft")
  })

  it("díj nélkül nincs díj-sor, és a Termékek ugyanaz", () => {
    render(<Rendelesed cart={dijKosar(0)} t={t} />)
    expect(screen.queryByTestId("rendelesed-utanvet-dij")).toBeNull()
    expect(termekekSor()?.replace(/\s/g, "")).toBe("1200Ft")
  })
})

/** AZ A v2 KARTYA (Picasso penztar.html): a kozos kartya, a cim a h2 szerep; kapcsolo (a2) nelkul a regi. MI PIROSIT: ha a regi oldal valtozna; ha az A v2 kartya nem a kozos lenne. */
describe("a Rendelésed kártya az A v2 jelző mögött", () => {
  const elemek = [sor("x", 3680, 1, null)]
  it("with a2: the shared card and the h2 role; without: the old square card", () => {
    const { unmount } = render(
      <Rendelesed cart={kosar(elemek, 7180)} t={t} a2 />,
    )
    const kartya = screen.getByTestId("rendelesed")
    expect(kartya.className).toContain("bg-tk-surface")
    expect(kartya.className).not.toContain("border-acr-line")
    expect(kartya.querySelector("h2")!.className).toContain("text-h2")
    unmount()
    render(<Rendelesed cart={kosar(elemek, 7180)} t={t} />)
    expect(screen.getByTestId("rendelesed").className).toContain(
      "border-acr-line",
    )
  })

  it("the back-to-details link: the outline button with the switch, the old square link without", () => {
    const { unmount } = render(
      <Rendelesed cart={kosar(elemek, 7180)} t={t} a2 />,
    )
    const link = screen.getByTestId("vissza-az-adatokhoz")
    expect(link.className).toContain("border-tk-ink")
    expect(link.className).toContain("w-full")
    unmount()
    render(<Rendelesed cart={kosar(elemek, 7180)} t={t} />)
    expect(screen.getByTestId("vissza-az-adatokhoz").className).toContain(
      "border-acr-line",
    )
  })

  it("the fixed-total note: at least the small role (13 px) in ink with the switch, the old 12 px muted text without", () => {
    const { unmount } = render(
      <Rendelesed cart={kosar(elemek, 7180)} t={t} a2 utanvetValaszthato />,
    )
    const jegyzet = screen.getByTestId("vegosszeg-tajekoztato")
    expect(jegyzet.className).toContain("text-small")
    expect(jegyzet.className).toContain("text-tk-ink")
    expect(jegyzet.className).not.toContain("text-[12px]")
    unmount()
    render(<Rendelesed cart={kosar(elemek, 7180)} t={t} utanvetValaszthato />)
    expect(screen.getByTestId("vegosszeg-tajekoztato").className).toContain(
      "text-[12px]",
    )
  })
})

/** MI PIROSÍT: a mondat ott áll, ahol utánvét nem választható (kártyás GLS automata, acrobot 85124), vagy teljes kártyás fedezetnél. */
describe("a végösszeg alatti mondat", () => {
  const kosarNyolcezer = kosar([sor("a", 8000, 1, null)], 8000)

  it("csak akkor áll, ha az utánvét a kínált módok között van", () => {
    render(<Rendelesed cart={kosarNyolcezer} t={t} utanvetValaszthato />)
    expect(screen.getByTestId("vegosszeg-tajekoztato")).toBeTruthy()
    cleanup()
    render(<Rendelesed cart={kosarNyolcezer} t={t} />)
    expect(screen.queryByTestId("vegosszeg-tajekoztato")).toBeNull()
  })

  it("covered by loyalty points: no note, and the points have their own row", () => {
    const fedezett = {
      ...(kosar([sor("a", 8000, 1, null)], 0) as object),
      credit_line_total: 8000,
      credit_lines: [{ reference: "loyalty_points", amount: 8000 }],
    } as never
    render(<Rendelesed cart={fedezett} t={t} utanvetValaszthato />)
    expect(screen.queryByTestId("vegosszeg-tajekoztato")).toBeNull()
    expect(screen.getByTestId("rendelesed-pont").textContent).toContain(
      "Hűségpont",
    )
    expect(screen.getByTestId("pont-bevaltva")).toBeTruthy()
  })

  it("teljes kártyás fedezetnél nincs, akkor sem, ha az utánvét kínálva van", () => {
    const fedezett = {
      ...(kosar([sor("a", 8000, 1, null)], 0) as object),
      credit_lines: [{ reference: "gift_card", amount: 8000 }],
    } as never
    render(<Rendelesed cart={fedezett} t={t} utanvetValaszthato />)
    expect(screen.queryByTestId("vegosszeg-tajekoztato")).toBeNull()
  })
})

// card 125456f5: a gift-card cart has no shipping row ("Szállítás: Ingyenes" read as a free parcel)
describe("a Rendelésed összesítő ajándékkártyánál", () => {
  it("has no shipping row; a goods cart keeps it", () => {
    const kartya = sor("kartya", 10000, 1, {
      acropora_line_item_kind: "gift_card",
    })
    const { unmount } = render(
      <Rendelesed cart={kosar([kartya], 10000)} t={t} />,
    )
    expect(document.body.textContent).not.toContain("Szállítás")
    unmount()
    render(
      <Rendelesed
        cart={kosar([sor("power-food", 3680, 1, null)], 7180)}
        t={t}
      />,
    )
    expect(document.body.textContent).toContain("Szállítás")
  })
})
