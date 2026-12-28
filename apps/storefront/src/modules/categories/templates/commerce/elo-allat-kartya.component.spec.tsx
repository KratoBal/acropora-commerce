import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/categories/korallok",
}))

import { translator } from "@lib/i18n/dictionary"

import EloAllatKartya from "./elo-allat-kartya"

type Valtozat = {
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  inventory_quantity?: number | null
  calculated_price?: unknown
}

const ar = (calculated: number) => ({
  calculated_amount: calculated,
  original_amount: calculated,
  currency_code: "huf",
  calculated_price: { price_list_type: "default" },
})

const termek = (
  valtozatok: Valtozat[],
  metadata: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
) =>
  ({
    id: "prod_1",
    handle: "acropora-austera",
    title: "Acropora austera",
    subtitle: "Zöld ágas",
    thumbnail: null,
    images: [],
    metadata,
    variants: valtozatok.map((v, i) => ({ id: `v${i}`, ...v })),
    ...extra,
  }) as never

const kezelt = (db: number): Valtozat => ({
  manage_inventory: true,
  allow_backorder: false,
  inventory_quantity: db,
  calculated_price: ar(45000),
})

const jelveny = () => screen.queryByTestId("kartya-jelveny")?.textContent

/**
 * AZ ELO ALLAT KARTYAJA. MI PIROSIT: ha az egyedi peldany jelvenye elmarad; ha
 * az elkelt peldany tovabbra is "Reszletek" gombot kap, vagy nincs
 * athuzva az ara; ha ket darabnal nem all a "2 db"; ha a felirat az angol
 * oldalon magyar marad (a jelveny, a gomb); ha a latin nev nem jelenik meg.
 */
describe("az élőállat-kártya", () => {
  afterEach(cleanup)

  it("kapható egyedi példány: jelvény és Részletek, a latin név dőlten", () => {
    render(
      <EloAllatKartya product={termek([kezelt(1)], { unique_piece: true })} />,
    )
    expect(jelveny()).toBe("1 db · Egyedi példány")
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe("Részletek")
    expect(screen.getByTestId("kartya-ar").className).not.toContain(
      "line-through",
    )
    expect(screen.getByText("Zöld ágas").className).toContain("italic")
    expect(
      screen.getByTestId("category-product-card-livestock").className,
    ).toContain("border-acr-line")
  })

  it("elkelt egyedi példány: Nem elérhető jelvény, Hasonlót keresek, áthúzott ár", () => {
    render(
      <EloAllatKartya product={termek([kezelt(0)], { unique_piece: true })} />,
    )
    expect(jelveny()).toBe("Nem elérhető")
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe(
      "Hasonlót keresek",
    )
    expect(screen.getByTestId("kartya-ar").className).toContain("line-through")
  })

  it("ugyanaz a nulla készlet egyedi jelző nélkül NEM elkelt", () => {
    render(<EloAllatKartya product={termek([kezelt(0)])} />)
    expect(jelveny()).toBeUndefined()
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe("Részletek")
  })

  it("pontosan két darabnál a darabszám jelvény áll", () => {
    render(<EloAllatKartya product={termek([kezelt(2)])} />)
    expect(jelveny()).toBe("2 db")
  })

  it("három darabnál és jelző nélkül nincs jelvény", () => {
    render(<EloAllatKartya product={termek([kezelt(3)])} />)
    expect(jelveny()).toBeUndefined()
  })

  it("az angol fordítóval a jelvény és a gomb angol", () => {
    const t = translator("en")
    const { unmount } = render(
      <EloAllatKartya
        product={termek([kezelt(1)], { unique_piece: true })}
        t={t}
      />,
    )
    expect(jelveny()).toBe("1 pc · One of a kind")
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe("Details")
    unmount()

    render(
      <EloAllatKartya
        product={termek([kezelt(0)], { unique_piece: true })}
        t={t}
      />,
    )
    expect(jelveny()).toBe("Not available")
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe(
      "Find a similar one",
    )
  })

  /**
   * A BETUMERET KET MODJA. MI PIROSIT: ha az elo allat lista kartyaja telefonon
   * elvesztene a kompakt betut (a ket oszlop szetesne); ha a vegyes lista
   * kartyaja a kompakt betuvel maradna a muszaki mellett.
   */
  describe("a betűméret módja", () => {
    const cimOsztaly = () => screen.getByRole("heading").className
    const arOsztaly = () => screen.getByTestId("kartya-ar").className

    it("alapból kompakt `small` alatt: az elo allat lista két oszlopához", () => {
      render(<EloAllatKartya product={termek([kezelt(1)])} />)
      expect(cimOsztaly()).toContain("text-[14px]")
      expect(cimOsztaly()).toContain("small:text-[18px]")
      expect(arOsztaly()).toContain("text-[16px]")
    })

    it("tomor=false: a teljes méret minden szélességen, mint a műszaki kártyán", () => {
      render(<EloAllatKartya product={termek([kezelt(1)])} tomor={false} />)
      expect(cimOsztaly()).toContain("text-[18px]")
      expect(cimOsztaly()).not.toContain("text-[14px]")
      expect(cimOsztaly()).not.toContain("small:")
      expect(arOsztaly()).toContain("text-[24px]")
      expect(arOsztaly()).not.toContain("text-[16px]")
    })
  })

  it("a termék oldalára visz mindkét linkkel", () => {
    render(<EloAllatKartya product={termek([kezelt(1)])} />)
    const linkek = screen.getAllByRole("link")
    expect(linkek.length).toBeGreaterThanOrEqual(2)
    for (const link of linkek)
      expect(link.getAttribute("href")).toBe("/hu/termek/acropora-austera")
  })
})

/**
 * A GOMB FELIRATA AZ A V2 NEZETBEN ("Megnezem", acrobot 71833). MI PIROSIT: ha a megadott felirat a kaphato kartyan nem jelenne meg; ha az elkelt kartya a megadott felirat miatt elvesztene a "Hasonlot keresek"-et; ha felirat nelkul a "Reszletek" valtozna.
 */
describe("az élőállat-kártya gombfelirata", () => {
  afterEach(cleanup)

  it("an available card takes the given label, a sold one keeps its own, none given keeps Részletek", () => {
    render(
      <EloAllatKartya
        product={termek([kezelt(1)], { unique_piece: true })}
        gombFelirat="Megnézem"
      />,
    )
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe("Megnézem")
    cleanup()
    render(
      <EloAllatKartya
        product={termek([kezelt(0)], { unique_piece: true })}
        gombFelirat="Megnézem"
      />,
    )
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe(
      "Hasonlót keresek",
    )
    cleanup()
    render(<EloAllatKartya product={termek([kezelt(1)])} />)
    expect(screen.getByTestId("kartya-reszletek").textContent).toBe("Részletek")
  })
})
