import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

vi.mock("@lib/data/cart", () => ({
  updateLineItem: vi.fn(),
  deleteLineItem: vi.fn(async () => undefined),
}))

import Item from "./index"

afterEach(cleanup)

/*
  A KOSAR-SOR ATHUZASA CSAK VALODI ARCSOKKENTESNEL (Omnibus 2/A., acrobot 2026-11-19: "ha a kosar sorahoz nincs meg ez az adat, a kosar
  NE huzzon at"; barracuda 57178: a KUPON nem arcsokkentes). A sor `original_total`-ja a listaar vagy a kupon elotti osszeg, nem egy korabbi
  eladasi ar; az egysegar a KEDVEZMENY ELOTTI `unit_price`, nem a `total / quantity`. MI PIROSIT: ha az `original_total` > `total`
  metaadat nelkul is athuz; ha egy kuponnal csokkentett, de arban nem csokkent sor athuz; ha a 30 napos legalacsonyabb ar nem nagyobb a
  fizetendonel, mégis athuz; ha az athuzott ar a listaar a referencia helyett; ha a sor osszegeben nem a darabszammal szorzott
  referencia all.
*/
const omnibus = (amount: string) => ({
  omnibus_lowest_price_30d: JSON.stringify({
    amount,
    currency: "huf",
    complete: true,
    history_begins: "2026-09-01",
    reduction_start: "2026-11-10",
  }),
})

function sor(
  over: {
    /** a SOR sajat metaadata (a backend masolata, csak akcios ar mellett keszul) */
    metadata?: Record<string, unknown> | null
    /** a valtozat (elo) metaadata: a kulcs itt akkor is allhat, ha az akcio mar veget ert */
    variantMetadata?: Record<string, unknown> | null
    unitPrice?: number
    total?: number
    quantity?: number
    original?: number
  } = {},
): HttpTypes.StoreCartLineItem {
  return {
    id: "item-1",
    quantity: over.quantity ?? 2,
    product_title: "Próba termék",
    title: "Kicsi",
    product_handle: "proba-termek",
    thumbnail: null,
    unit_price: over.unitPrice ?? 92000,
    total: over.total ?? 184000,
    original_total: over.original ?? 300000,
    metadata: "metadata" in over ? over.metadata : null,
    variant: {
      id: "variant-1",
      title: "Kicsi",
      metadata: "variantMetadata" in over ? over.variantMetadata : null,
      product: { id: "prod-1", metadata: {}, images: [] },
    },
  } as unknown as HttpTypes.StoreCartLineItem
}

const rajzol = (item: HttpTypes.StoreCartLineItem) =>
  render(
    <table>
      <tbody>
        <Item item={item} type="full" currencyCode="huf" />
      </tbody>
    </table>,
  )

describe("a kosár sorának áthúzása", () => {
  it("metaadat nélkül nincs áthúzás, csak a fizetendő ár (az original_total nagyobb, mégsem)", () => {
    rajzol(sor())
    expect(screen.queryByTestId("product-unit-original-price")).toBeNull()
    expect(screen.queryByTestId("product-original-price")).toBeNull()
    expect(screen.getByTestId("product-price").textContent).toMatch(/184\s000/)
  })

  /*
    A KULCS ALL, AKCIO NINCS (barracuda 77278): a termeklap csak `price_list_type === "sale"` mellett huz at, es az OS a kulcsot csak a kovetkezo
    korben torli. A kosar a SOR masolatabol olvas, amit a backend csak akcios ar mellett keszit: a valtozaton allo kulcs onmagaban nem huz at.
    MI PIROSIT: ha a kosar-sor megint a valtozat elo metaadatabol dont.
  */
  it("a változaton álló kulcs önmagában nem húz át: a sor másolat nélkül (akció nincs) csak a fizetendő árat mutatja", () => {
    rajzol(sor({ metadata: null, variantMetadata: omnibus("100000") }))
    expect(screen.queryByTestId("product-unit-original-price")).toBeNull()
    expect(screen.queryByTestId("product-original-price")).toBeNull()
    expect(screen.getByTestId("product-price").textContent).toMatch(/184\s000/)
  })

  it("valódi árcsökkentésnél a 30 napos legalacsonyabb ár van áthúzva (egységár és sorösszeg), nem a listaár", () => {
    // 2 db, fizetendő 184 000 (92 000 / db), a 30 napos legalacsonyabb 100 000 / db, a listaár 150 000 / db
    rajzol(sor({ metadata: omnibus("100000") }))
    expect(
      screen.getByTestId("product-unit-original-price").textContent,
    ).toMatch(/100\s000/)
    expect(screen.getByTestId("product-original-price").textContent).toMatch(
      /200\s000/,
    )
  })

  it("az áthúzott összeg felirata: Korábbi legalacsonyabb ár, és csak áthúzásnál áll", () => {
    // a felirat nélküli áthúzott szám "régi árnak" olvasódik, pedig a 30 napos legalacsonyabb ár (a termékoldalon is ez a felirat áll mellette)
    const { unmount } = rajzol(sor({ metadata: omnibus("100000") }))
    expect(
      screen.getByTestId("product-unit-reference-label").textContent,
    ).toMatch(/^Korábbi legalacsonyabb ár:/)
    expect(screen.getByTestId("product-reference-label").textContent).toMatch(
      /^Korábbi legalacsonyabb ár:/,
    )
    // asztali nézetben a sorösszeg mellett a felirat rejtett (az egységár oszlopa viseli), telefonon látszik
    expect(screen.getByTestId("product-reference-label").className).toContain(
      "small:hidden",
    )
    unmount()
    rajzol(sor())
    expect(screen.queryByTestId("product-unit-reference-label")).toBeNull()
    expect(screen.queryByTestId("product-reference-label")).toBeNull()
  })

  it("az összegző előnézetben (nincs egységár oszlop) a felirat a sorösszeg mellett látszik", () => {
    render(
      <table>
        <tbody>
          <Item
            item={sor({ metadata: omnibus("100000") })}
            type="preview"
            currencyCode="huf"
          />
        </tbody>
      </table>,
    )
    const felirat = screen.getByTestId("product-reference-label")
    expect(felirat.textContent).toMatch(/^Korábbi legalacsonyabb ár:/)
    expect(felirat.className).not.toContain("small:hidden")
  })

  it("ha a 30 napos legalacsonyabb ár nem nagyobb a fizetendőnél, nincs áthúzás", () => {
    for (const amount of ["92000", "80000"]) {
      const { unmount } = rajzol(sor({ metadata: omnibus(amount) }))
      expect(screen.queryByTestId("product-unit-original-price")).toBeNull()
      expect(screen.queryByTestId("product-original-price")).toBeNull()
      unmount()
    }
  })

  it("a kupon nem árcsökkentés: a kuponnal csökkentett, de árában nem csökkent sor nem húz át", () => {
    // kedvezmény előtti egységár 100 000 = a 30 napos legalacsonyabb; a kupon után 2 db összesen 180 000
    rajzol(
      sor({ metadata: omnibus("100000"), unitPrice: 100000, total: 180000 }),
    )
    expect(screen.queryByTestId("product-unit-original-price")).toBeNull()
    expect(screen.queryByTestId("product-original-price")).toBeNull()
  })

  it("az akciós sor áthúzása a kupontól független: ugyanaz kuponnal és anélkül", () => {
    const kupon = rajzol(
      sor({ metadata: omnibus("100000"), unitPrice: 92000, total: 150000 }),
    )
    const kuponos = [
      screen.getByTestId("product-unit-original-price").textContent,
      screen.getByTestId("product-original-price").textContent,
    ]
    kupon.unmount()
    rajzol(
      sor({ metadata: omnibus("100000"), unitPrice: 92000, total: 184000 }),
    )
    expect([
      screen.getByTestId("product-unit-original-price").textContent,
      screen.getByTestId("product-original-price").textContent,
    ]).toEqual(kuponos)
    expect(kuponos[0]).toMatch(/100\s000/)
    expect(kuponos[1]).toMatch(/200\s000/)
  })
})
