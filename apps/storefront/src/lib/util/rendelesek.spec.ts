import { describe, expect, it } from "vitest"

import {
  allapotFajta,
  fizetesiAllapot,
  rendelesCsoportok,
  rendelesDatum,
  rendelesDatumRovid,
  rendelesSzam,
  kapcsoltFelirat,
  kapcsoltRendeles,
} from "./rendelesek"

const allapot = (order_id: string, status: string, label = status) => ({
  order_id,
  status,
  label,
  updated_at: "2026-09-29T10:00:00.000Z",
})

/**
 * A RENDELESEK CSOPORTOSITASA (249:37). MI PIROSIT: ha egy lezart rendeles
 * felul marad; ha egy nyitott (akar Visszaigazolva) lecsuszik; ha egy allapot
 * nelkuli rendeles eltunik vagy lezartnak szamit; ha a sorrend felborul.
 */
describe("a rendelések csoportosítása", () => {
  const rendelesek = [
    { id: "a" },
    { id: "b" },
    { id: "c" },
    { id: "d" },
    { id: "e" },
  ]
  const allapotok = [
    allapot("a", "confirmed"),
    allapot("b", "closed"),
    allapot("c", "out_for_delivery"),
    allapot("d", "closed_unsuccessfully"),
  ]

  it("a két lezárt a Korábbiak közé, minden más felül, a sorrend marad", () => {
    const { nyitott, korabbi } = rendelesCsoportok(rendelesek, allapotok)
    expect(nyitott.map((s) => s.rendeles.id)).toEqual(["a", "c", "e"])
    expect(korabbi.map((s) => s.rendeles.id)).toEqual(["b", "d"])
  })

  it("az állapot nélküli rendelés nyitott, állapot nélkül", () => {
    const { nyitott } = rendelesCsoportok(rendelesek, allapotok)
    expect(nyitott.find((s) => s.rendeles.id === "e")?.allapot).toBeNull()
  })
})

describe("a címke fajtája, a dátum és a szám", () => {
  it("nyitott, teljesítve, sikertelen", () => {
    expect(allapotFajta("pending_processing")).toBe("nyitott")
    expect(allapotFajta("confirmed")).toBe("nyitott")
    expect(allapotFajta("closed")).toBe("teljesitve")
    expect(allapotFajta("closed_unsuccessfully")).toBe("sikertelen")
  })

  /*
   * A DATUM BUDAPESTI NAP, NEM UTC: este fel 12-kor (UTC) Budapesten mar a
   * kovetkezo nap van.
   */
  it("a dátum budapesti idő szerint áll, hosszú és rövid alakban", () => {
    expect(rendelesDatum("2026-09-28T22:30:00.000Z")).toBe(
      "2026. szeptember 29.",
    )
    expect(rendelesDatumRovid("2026-09-28T10:00:00.000Z")).toBe("2026. 09. 28.")
    expect(rendelesDatum(null)).toBe("")
  })

  it("a rendelésszám a Medusa sorszáma, a fizetés magyarul", () => {
    expect(rendelesSzam(42)).toBe("#42")
    expect(rendelesSzam(null)).toBe("")
    expect(fizetesiAllapot("captured")).toBe("kifizetve")
    expect(fizetesiAllapot("valami_uj")).toBe("")
  })

  /*
    A FIZETES FAJTAJA SZERINT, a vendeg-lap szabalyaval (acrobot 60913). MI PIROSIT: a feloldott kartya-zarolas (a gyujto
    canceled) "fizetés törölve" marad; az utanvet vagy a bolti fizetes "fizetésre vár"; egy MAS canceled rendeles (visszavont)
    vagy egy kifizetett rendeles felirata megvaltozik; fajta nelkul (regi bolt) a nyers felirat elvesz.
  */
  it("a fizetes fajtaja szerinti felirat: feloldott zarolas, utanvet, bolti fizetes; minden mas a nyers", () => {
    expect(fizetesiAllapot("canceled", undefined, "card_released")).toBe(
      "fizetés az áru megérkezése után",
    )
    expect(fizetesiAllapot("not_paid", undefined, "card_released")).toBe(
      "fizetés az áru megérkezése után",
    )
    // a cash on delivery order reads "utánvét" (nautilus B7, acrobot 76045: the list names the way of paying, not the moment)
    expect(fizetesiAllapot("awaiting", undefined, "cod")).toBe("utánvét")
    expect(fizetesiAllapot("awaiting", undefined, "store")).toBe(
      "fizetés a boltban, átvételkor",
    )
    expect(fizetesiAllapot("canceled", undefined, "card")).toBe(
      "fizetés törölve",
    )
    expect(fizetesiAllapot("canceled", undefined, null)).toBe("fizetés törölve")
    expect(fizetesiAllapot("awaiting", undefined, "transfer")).toBe(
      "fizetésre vár",
    )
    expect(fizetesiAllapot("not_paid", undefined, "card_link")).toBe(
      "fizetésre vár",
    )
    expect(fizetesiAllapot("captured", undefined, "cod")).toBe("kifizetve")
    expect(fizetesiAllapot("awaiting")).toBe("fizetésre vár")
  })

  /*
    A ZAROLAS VEVOI NYELVEN (acrobot 60944). MI PIROSIT: a kartyas zarolas "engedélyezve" marad (a level "zároltuk"-ot mond); a
    bolti fizetes (azonnal authorized) "összeg zárolva a kártyán" lesz, pedig nincs kartya; egy lezart rendelesen zarolas-szo all;
    egy nyitott rendelesen eltunik; egy lezart rendeles MAS fizetesi szava (kifizetve, visszaterites) eltunik.
  */
  it("a zarolas vevoi nyelven; a bolti fizetes nem zarolas; lezart rendelesen nincs zarolas-szo", () => {
    expect(fizetesiAllapot("authorized", undefined, "card")).toBe(
      "összeg zárolva a kártyán",
    )
    expect(fizetesiAllapot("partially_authorized", undefined, null)).toBe(
      "összeg részben zárolva",
    )
    expect(fizetesiAllapot("authorized", undefined, "store")).toBe(
      "fizetés a boltban, átvételkor",
    )
    for (const uzleti of ["closed", "closed_unsuccessfully"]) {
      expect(
        fizetesiAllapot("partially_authorized", undefined, "card", uzleti),
      ).toBe("")
      expect(fizetesiAllapot("authorized", undefined, null, uzleti)).toBe("")
      expect(fizetesiAllapot("captured", undefined, "card", uzleti)).toBe(
        "kifizetve",
      )
      expect(fizetesiAllapot("refunded", undefined, "card", uzleti)).toBe(
        "visszatérítve",
      )
    }
    expect(fizetesiAllapot("authorized", undefined, "card", "stocking")).toBe(
      "összeg zárolva a kártyán",
    )
  })
})

describe("a pár-rendelés (P4-2)", () => {
  it("a metadatából olvassa, mindkét irányban, és mondja, melyik a bolti", () => {
    expect(kapcsoltRendeles({ acropora_pickup_order_id: "order_2" })).toEqual({
      id: "order_2",
      bolti: true,
    })
    expect(kapcsoltRendeles({ acropora_parent_order_id: "order_1" })).toEqual({
      id: "order_1",
      bolti: false,
    })
    expect(kapcsoltRendeles({})).toBeNull()
    expect(kapcsoltRendeles(null)).toBeNull()
    expect(kapcsoltRendeles({ acropora_pickup_order_id: 5 })).toBeNull()
  })

  it("a felirat a pár számát és fajtáját adja", () => {
    expect(kapcsoltFelirat(13, true)).toBe(
      "Ugyanabból a vásárlásból: #13, bolti átvétel",
    )
    expect(kapcsoltFelirat(12, false)).toBe(
      "Ugyanabból a vásárlásból: #12, kiszállítás",
    )
  })
})
