import { describe, expect, it } from "vitest"

import fixtura from "./__fixtures__/homepage-content-record.fixture.json"
import { ervenyesRekord } from "./kezdolap-rekord"

/*
  A REKORD ELLENORZESE, A KOZOS FIXTURAVAL. A fixtura nautilus fajlja
  (agents/nautilus/atadas/kezdolap-2026-10-26/homepage-content-record.fixture.json,
  sha256 721fb621...), a backend specje ugyanazokat a rontasokat futtatja.
  MI PIROSIT: ha a kozos fixtura nem megy at; ha egy rontas (hianyzo/ismetlodo
  blokk, ismeretlen kulcs, `contact` a lableceben, veszelyes link, hosszkorlat,
  extra mezo) elfogadasra kerul; ha egy korabbi rekord (blocks/footer nelkul)
  hirtelen elbukik.
*/
const jo = () => structuredClone(fixtura) as Record<string, unknown>
const ok = (x: unknown) => ervenyesRekord(x).ok
/* a rontasok szabadon irnak a rekordba (hianyzo, extra, rossz tipusu mezo): ezert laza tipus */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Laza = Record<string, any>
const modosit = (f: (r: Laza) => void) => {
  const r = jo() as Laza
  f(r)
  return r
}

describe("a kezdőlap-rekord ellenőrzése", () => {
  it("a közös fixtúra érvényes, a blocks és a footer nélküli régi rekord is", () => {
    expect(ok(jo())).toBe(true)
    const regi = modosit((r) => {
      delete r.blocks
      delete r.footer
    })
    expect(ok(regi)).toBe(true)
    expect(ok(modosit((r) => (r.blocks = null)))).toBe(true)
    expect(ok(modosit((r) => (r.footer = null)))).toBe(true)
  })

  it("a blokk-lista: nyolc fix blokk egyszer, sem hiányzó, sem ismétlődő, sem ismeretlen", () => {
    expect(ok(modosit((r) => r.blocks.pop()))).toBe(false)
    expect(ok(modosit((r) => (r.blocks[1] = { ...r.blocks[0] })))).toBe(false)
    expect(
      ok(modosit((r) => r.blocks.push({ key: "hero", visible: true }))),
    ).toBe(false)
    expect(
      ok(modosit((r) => (r.blocks[7] = { key: "sajat-x", visible: true }))),
    ).toBe(false)
    expect(ok(modosit((r) => (r.blocks[0].visible = "true")))).toBe(false)
    expect(ok(modosit((r) => (r.blocks[0].body = "<p>x</p>")))).toBe(false)
  })

  it("a lábléc: korlátok, ismeretlen kulcs (contact), veszélyes cím", () => {
    expect(ok(modosit((r) => (r.footer.contact = { address: "x" })))).toBe(
      false,
    )
    expect(ok(modosit((r) => delete r.footer.social))).toBe(false)
    // ugyanaz a határ, mint a backend specjében (#567): 4001 és 8000 még jó, 8001 nem
    expect(ok(modosit((r) => (r.footer.intro = "x".repeat(4001))))).toBe(true)
    expect(ok(modosit((r) => (r.footer.intro = "x".repeat(8000))))).toBe(true)
    expect(ok(modosit((r) => (r.footer.intro = "x".repeat(8001))))).toBe(false)
    expect(ok(modosit((r) => (r.footer.bottom_text = "x".repeat(301))))).toBe(
      false,
    )
    expect(
      ok(
        modosit((r) => {
          r.footer.columns = Array.from({ length: 5 }, () => ({
            title: "T",
            links: [],
          }))
        }),
      ),
    ).toBe(false)
    expect(
      ok(
        modosit((r) => {
          r.footer.columns[0].links = Array.from({ length: 13 }, (_, i) => ({
            label: `L${i}`,
            href: "/x",
          }))
        }),
      ),
    ).toBe(false)
    for (const rossz of [
      "javascript:alert(1)",
      "data:text/html,x",
      "//evil.example",
      "mailto:a@b.hu",
      "https://a b.hu",
    ])
      expect({
        rossz,
        ok: ok(modosit((r) => (r.footer.columns[0].links[0].href = rossz))),
      }).toEqual({
        rossz,
        ok: false,
      })
    for (const rossz of ["/facebook", "javascript:alert(1)", "facebook.com/x"])
      expect({
        rossz,
        ok: ok(modosit((r) => (r.footer.social.facebook = rossz))),
      }).toEqual({
        rossz,
        ok: false,
      })
    // az üres oszlopcím az OS szabálya szerint érvényes, a túl hosszú nem
    expect(ok(modosit((r) => (r.footer.columns[0].title = "")))).toBe(true)
    expect(
      ok(modosit((r) => (r.footer.columns[0].title = "x".repeat(101)))),
    ).toBe(false)
  })

  it("a többi kulcs: ismeretlen kulcs, slides kötelező, szöveg-kulcs és -hossz, handle-ek", () => {
    expect(ok(modosit((r) => (r.valami = 1)))).toBe(false)
    expect(ok(modosit((r) => delete r.slides))).toBe(false)
    expect(ok(modosit((r) => (r.texts["Rossz Kulcs"] = "x")))).toBe(false)
    expect(ok(modosit((r) => (r.texts["mit.cim"] = "x".repeat(2001))))).toBe(
      false,
    )
    expect(ok(modosit((r) => (r.featured_handles = ["a", "a"])))).toBe(false)
    expect(ok(modosit((r) => (r.featured_handles = ["../x"])))).toBe(false)
    expect(
      ok(
        modosit(
          (r) =>
            (r.featured_handles = Array.from(
              { length: 13 },
              (_, i) => `k-${i}`,
            )),
        ),
      ),
    ).toBe(false)
    for (const nem of [null, undefined, "szöveg", 5, []])
      expect(ok(nem)).toBe(false)
  })

  it("a logósáv márka-handle-jei: opcionálisak, egyszer, egy útszakasz, nincs tizenkettes korlát", () => {
    expect(ok(modosit((r) => delete r.featured_brand_handles))).toBe(true)
    expect(ok(modosit((r) => (r.featured_brand_handles = null)))).toBe(true)
    expect(ok(modosit((r) => (r.featured_brand_handles = [])))).toBe(true)
    expect(
      ok(modosit((r) => (r.featured_brand_handles = ["fauna-marin", "d-d"]))),
    ).toBe(true)
    expect(
      ok(
        modosit(
          (r) =>
            (r.featured_brand_handles = Array.from(
              { length: 60 },
              (_, i) => `m-${i}`,
            )),
        ),
      ),
    ).toBe(true)
    expect(
      ok(
        modosit(
          (r) =>
            (r.featured_brand_handles = Array.from(
              { length: 501 },
              (_, i) => `m-${i}`,
            )),
        ),
      ),
    ).toBe(false)
    for (const rossz of ["", "../x", "a/b", "Nagy", "-a", 5])
      expect(ok(modosit((r) => (r.featured_brand_handles = [rossz])))).toBe(
        false,
      )
    expect(
      ok(modosit((r) => (r.featured_brand_handles = ["d-d", "d-d"]))),
    ).toBe(false)
    expect(ok(modosit((r) => (r.featured_brand_handles = "d-d")))).toBe(false)
  })

  it("a szerver-jelölő (tisztitott) az OS rekordjában ismeretlen kulcs: elutasítva", () => {
    expect(ok(modosit((r) => (r.tisztitott = true)))).toBe(false)
  })

  it("az első hibát megnevezi", () => {
    const eredmeny = ervenyesRekord(modosit((r) => (r.footer.contact = {})))
    expect(eredmeny.ok).toBe(false)
    if (!eredmeny.ok) expect(eredmeny.hiba).toContain("footer")
  })
})

/*
  A HIRLEVEL-SOR AZ ELONEZETBEN (kirakat-lablec-kep): a bolt validatoraval
  azonos szabaly (#577). MI PIROSIT: a beallitott sor elutasitva (az OS
  elonezete akkor hibat kapna); egy ures hozzajarulas vagy gomb, egy extra
  vagy hianyzo mezo atmegy.
*/
describe("a kezdőlap-rekord: a hírlevél-sor", () => {
  const sor = {
    enabled: false,
    title: "",
    text: "Iratkozz fel!",
    consent_text: "Hozzájárulok.",
    button: "Feliratkozás",
  }
  it("a beállított és a null sor érvényes, a sérült nem", () => {
    expect(ok(modosit((r) => (r.newsletter = sor)))).toBe(true)
    expect(ok(modosit((r) => (r.newsletter = null)))).toBe(true)
    for (const rossz of [
      { ...sor, consent_text: "  " },
      { ...sor, button: "" },
      { ...sor, enabled: "igen" },
      { ...sor, extra: 1 },
      { ...sor, text: "x".repeat(501) },
    ])
      expect(ok(modosit((r) => (r.newsletter = rossz)))).toBe(false)
    const { title: _t, ...cimNelkul } = sor
    expect(ok(modosit((r) => (r.newsletter = cimNelkul)))).toBe(false)
  })
})

describe("a dia gombja a csatorna-cimekre is mehet (A v2)", () => {
  const dia = (over: Record<string, unknown>) => ({
    eyebrow: "YouTube",
    title: "Cím",
    text: "Szöveg",
    cta: "Megnézem",
    cta_href: "/hu/store",
    cta2: "",
    cta2_href: null,
    caption: "",
    caption2: "",
    image_url: null,
    image_alt: "",
    ...over,
  })
  const diaval = (over: Record<string, unknown>) =>
    modosit((r) => (r.slides = [dia(over)]))

  it("a shop path is still fine (the control of the cases below)", () => {
    expect(ok(diaval({}))).toBe(true)
  })

  it("a YouTube/Facebook https address is accepted on both buttons, any other external address is not", () => {
    expect(ok(diaval({ cta_href: "https://www.youtube.com/@acropora" }))).toBe(
      true,
    )
    expect(ok(diaval({ cta2_href: "https://www.facebook.com/acropora" }))).toBe(
      true,
    )
    for (const rossz of [
      "https://evil.example/x",
      "https://youtube.com.evil.example/x",
      "http://www.youtube.com/x",
      "javascript:alert(1)",
    ])
      expect([rossz, ok(diaval({ cta_href: rossz }))]).toEqual([rossz, false])
  })
})
