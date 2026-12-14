import { describe, expect, it } from "vitest"

import {
  ERKEZETT_ABLAK_NAP,
  erkezettNap,
  mostErkezettValogatas,
  rovidNap,
} from "./valogatas"

const kulcs = (nap: string, over: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, arrived_on: nap, ...over })
const RAKTAR = [
  { manage_inventory: true, allow_backorder: false, inventory_quantity: 1 },
]
const ELADVA = [
  { manage_inventory: true, allow_backorder: false, inventory_quantity: 0 },
]
const t = (
  id: string,
  nap: string | null,
  letrehozva = "2026-11-15T00:00:00Z",
  variants: typeof RAKTAR | null = RAKTAR,
) => ({
  id,
  created_at: letrehozva,
  metadata: nap ? { livestock_arrived: kulcs(nap) } : {},
  variants,
})
const MA = "2026-12-13"

/**
 * A "MOST ERKEZETT" VALOGATAS (A v2, e4352fe7). MI PIROSIT: ha a kulcsot nem a szerzodes szerint olvasna (rossz verzio, kitalalt nap, tobbletkulcs, nem szoveg); ha a regi (30 napnal regebbi) vagy jovobeli
 * erkezes "most erkezett" lenne; ha a beerkezes napja nem csokkeno sorrendben allna; ha kulcs nelkul a letrehozasi sor ne jonne; ha vegyes lenne a ketto (kulcsos es kulcs nelkuli egy sorban); ha volna kulcs,
 * de egyik sem friss, mégis lenne sor; ha a nap-felirat rossz nyelvu.
 */
describe("erkezettNap", () => {
  it("exactly the contract: v1, a real day, no other key", () => {
    expect(erkezettNap({ livestock_arrived: kulcs("2026-12-10") })).toBe(
      "2026-12-10",
    )
    expect(erkezettNap({ livestock_arrived: kulcs("2026-02-31") })).toBeNull()
    expect(
      erkezettNap({
        livestock_arrived: JSON.stringify({ v: 2, arrived_on: "2026-12-10" }),
      }),
    ).toBeNull()
    expect(
      erkezettNap({ livestock_arrived: kulcs("2026-12-10", { x: 1 }) }),
    ).toBeNull()
    expect(erkezettNap({ livestock_arrived: "nem json" })).toBeNull()
    expect(
      erkezettNap({ livestock_arrived: { v: 1, arrived_on: "2026-12-10" } }),
    ).toBeNull()
    expect(erkezettNap({})).toBeNull()
    expect(erkezettNap(null)).toBeNull()
  })
})

describe("mostErkezettValogatas", () => {
  it("fresh keyed products only, newest arrival first, the badge day is the arrival day", () => {
    const lista = [
      t("regi", "2026-10-01"),
      t("a", "2026-12-05"),
      t("b", "2026-12-12"),
      t("kulcs-nelkul", null),
      t("jovo", "2027-01-01"),
      t("c", "2026-12-10"),
    ]
    expect(mostErkezettValogatas(lista, MA)).toEqual([
      { id: "b", erkezett: "2026-12-12" },
      { id: "c", erkezett: "2026-12-10" },
      { id: "a", erkezett: "2026-12-05" },
    ])
  })

  it("the window's first day counts, the day before does not", () => {
    expect(ERKEZETT_ABLAK_NAP).toBe(30)
    const lista = [t("hatar", "2026-11-13"), t("kint", "2026-11-12")]
    expect(mostErkezettValogatas(lista, MA).map((e) => e.id)).toEqual(["hatar"])
  })

  it("no product has a key yet: the creation-date row, with no arrival day claimed", () => {
    const lista = [
      t("regi", null, "2026-11-01T00:00:00Z"),
      t("uj", null, "2026-12-01T00:00:00Z"),
      t("kozep", null, "2026-11-15T00:00:00Z"),
    ]
    expect(mostErkezettValogatas(lista, MA)).toEqual([
      { id: "uj", erkezett: null },
      { id: "kozep", erkezett: null },
      { id: "regi", erkezett: null },
    ])
  })

  it("keys exist but none is fresh: no row (a month-old arrival is not 'just arrived')", () => {
    expect(
      mostErkezettValogatas([t("regi", "2026-09-01"), t("x", null)], MA),
    ).toEqual([])
  })

  it("at most six, and a mixed list is never mixed: keyed products do not pull in unkeyed ones", () => {
    const sok = Array.from({ length: 9 }, (_, i) => t(`k${i}`, "2026-12-10"))
    expect(mostErkezettValogatas([...sok, t("nincs", null)], MA)).toHaveLength(
      6,
    )
    expect(
      mostErkezettValogatas([t("egy", "2026-12-10"), t("nincs", null)], MA).map(
        (e) => e.id,
      ),
    ).toEqual(["egy"])
  })
})

describe("only buyable products (barracuda 71500)", () => {
  it("a sold unique piece, or a product without variants, is not in the row, with a key or without one", () => {
    const kulcsos = [
      t("eladva", "2026-12-12", undefined, ELADVA),
      t("nincs-valtozat", "2026-12-11", undefined, null),
      t("jo", "2026-12-10"),
    ]
    expect(mostErkezettValogatas(kulcsos, MA).map((e) => e.id)).toEqual(["jo"])
    const kulcsNelkul = [
      t("eladva", null, "2026-12-01T00:00:00Z", ELADVA),
      t("jo", null, "2026-11-01T00:00:00Z"),
    ]
    expect(mostErkezettValogatas(kulcsNelkul, MA).map((e) => e.id)).toEqual([
      "jo",
    ])
  })

  it("a sold fresh piece alone leaves no row; a backorderable or unmanaged one stays", () => {
    expect(
      mostErkezettValogatas([t("eladva", "2026-12-12", undefined, ELADVA)], MA),
    ).toEqual([])
    const rendelheto = [
      { manage_inventory: true, allow_backorder: true, inventory_quantity: 0 },
    ]
    const nemKezelt = [
      {
        manage_inventory: false,
        allow_backorder: false,
        inventory_quantity: 0,
      },
    ]
    expect(
      mostErkezettValogatas(
        [
          t("a", "2026-12-12", undefined, rendelheto),
          t("b", "2026-12-11", undefined, nemKezelt),
        ],
        MA,
      ).map((e) => e.id),
    ).toEqual(["a", "b"])
  })
})

/**
 * A SOR MODJAT A TELJES LISTA DONTI EL (barracuda 71502). MI PIROSIT: ha egy ELADOTT, kulcsos darab eltunese a sort letrehozasi ("Uj a boltban") sorra billentene, es kulcs nelkuli, megveheto termeket mutatna a friss helyett; ha a kulcsos mod
 * a megveheto termekek kozt nem talalna frisset, de a sor nem uresen, hanem a letrehozasi sorral jelenne meg; ha a kulcsos mod (a teljes listan) a megvehetoseget is megtartana.
 */
describe("the row's mode is decided on the whole list (barracuda 71502)", () => {
  it("a sold keyed piece keeps the row keyed: the unkeyed buyable products are not pulled in as 'new'", () => {
    const lista = [
      t("eladva", "2026-12-12", undefined, ELADVA),
      t("kulcs-nelkul", null, "2026-12-01T00:00:00Z"),
    ]
    expect(mostErkezettValogatas(lista, MA)).toEqual([])
  })

  it("a sold keyed piece and a buyable keyed one: only the buyable one, with its arrival day", () => {
    const lista = [
      t("eladva", "2026-12-12", undefined, ELADVA),
      t("jo", "2026-12-10"),
      t("kulcs-nelkul", null, "2026-12-01T00:00:00Z"),
    ]
    expect(mostErkezettValogatas(lista, MA)).toEqual([
      { id: "jo", erkezett: "2026-12-10" },
    ])
  })

  it("only a sold keyed piece has a key and it is not fresh: still no row, not the creation-date row", () => {
    const lista = [
      t("eladva-regi", "2026-09-01", undefined, ELADVA),
      t("kulcs-nelkul", null, "2026-12-01T00:00:00Z"),
    ]
    expect(mostErkezettValogatas(lista, MA)).toEqual([])
  })

  it("no key anywhere (sold or not): the creation-date row of the buyable products, as before", () => {
    const lista = [
      t("eladva", null, "2026-12-12T00:00:00Z", ELADVA),
      t("jo", null, "2026-12-01T00:00:00Z"),
    ]
    expect(mostErkezettValogatas(lista, MA)).toEqual([
      { id: "jo", erkezett: null },
    ])
  })
})

describe("rovidNap", () => {
  it("short day in the page's language", () => {
    expect(rovidNap("2026-12-12", "hu")).toBe("dec. 12.")
    expect(rovidNap("2026-12-12", "en")).toBe("12 Dec")
  })
})
