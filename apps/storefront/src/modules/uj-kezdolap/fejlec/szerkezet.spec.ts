import { pontCel, type MenuPont } from "@modules/kezdolap/fejlec/menu-adat"
import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * AZ A V2 FEJLEC SZERKEZETE (card e9517f61; a kezdolap-fejlec spec-jenek parja: WCAG 2.5.8 `target-size`, es a ket orokolt biztositek). A jsdom nem szamol elrendezest, ezert a forrast meri.
 * MI PIROSIT: a kosar-link a 44 pixeles burkolo nelkul marad; a Fiokom vagy a kereso gombja 44 pixelnel alacsonyabb; a logo nem a middleware altal kihagyott /images alol jon; a menusor
 * halott linket kap (nincs cel nelkuli pont); a lap a regi fejlecet is behuzna (egyszerre ket fejlec).
 */
const forras = readFileSync(join(__dirname, "index.tsx"), "utf-8")

describe("az A v2 fejlec", () => {
  it("a kosár-link a 44 pixeles burkolóban áll", () => {
    const burkolo = forras.match(
      /data-testid="uj-kosar"[\s\S]{0,900}?<CartButton/,
    )
    expect(burkolo).not.toBeNull()
    expect(burkolo?.[0]).toContain("[&_[data-testid=nav-cart-link]]:h-11")
    expect(burkolo?.[0]).toContain("[&_[data-testid=nav-cart-link]]:min-w-11")
  })

  it("a Fiókom link és a kereső gombja legalább 44 pixel magas", () => {
    expect(
      forras.match(/href="\/account"[\s\S]*?data-testid="uj-fiok"/)?.[0],
    ).toContain("min-h-11")
    // TELEFONON IS ELERHETO (Picasso 72140, 2. pont): nem `hidden`, a jel 44 px-es celpont, a felolvaso a szot kapja (aria-label)
    const fiok = forras.match(
      /href="\/account"[\s\S]*?data-testid="uj-fiok"/,
    )![0]
    expect(fiok).not.toMatch(/className="hidden/)
    expect(fiok).toContain("min-w-11")
    expect(forras).toMatch(
      /data-testid="uj-fiok"\s+aria-label=\{t\("header.account"\)\}/,
    )
    expect(forras).toMatch(/small:h-11 small:w-auto small:min-w-0 small:flex-1/)
    expect(forras).toMatch(/flex h-full w-12 shrink-0/)
  })

  it("a logó a middleware által kihagyott /images alól jön, és a fájl megvan", () => {
    const src = forras.match(/<img[\s\S]*?src="([^"]+)"/)?.[1]
    expect(src).toBe("/images/acropora-logo.svg")
    expect(() =>
      readFileSync(
        join(__dirname, "..", "..", "..", "..", "public", src!.slice(1)),
      ),
    ).not.toThrow()
  })

  it("every menu link has a target, and the old header is not pulled in", () => {
    // a cel egy helyen all (`pontCel`), a sor es a telefonos panel ugyanazt hasznalja: sajat cim, elso oszlop, "osszes", vegul a katalogus
    const pont = (over: Partial<MenuPont>): MenuPont => ({
      felirat: "x",
      osszes: null,
      href: null,
      oszlopok: [],
      kartya: null,
      ...over,
    })
    const oszlop = { cim: "o", href: "/o", linkek: [] }
    expect(pontCel(pont({ href: "/sajat", oszlopok: [oszlop] }))).toBe("/sajat")
    expect(pontCel(pont({ oszlopok: [oszlop] }))).toBe("/o")
    expect(pontCel(pont({ osszes: { nev: "a", href: "/osszes" } }))).toBe(
      "/osszes",
    )
    expect(pontCel(pont({}))).toBe("/store")
    expect(forras).not.toContain("KezdolapFejlec")
    expect(forras).not.toContain('@modules/kezdolap/fejlec"')
  })

  it("a kosár-gomb az összeget is mutatja; az ingyenes-szállítás csík NINCS a fejlécben (a kosárba és a termékoldalra költözött)", () => {
    expect(forras).toMatch(/<CartButton osszegMutat \/>/)
    expect(forras).not.toContain("SzallitasiCsik")
    expect(forras).not.toContain("szallitasi-csik")
  })

  /**
   * A FEJLEC PICASSO TERVE SZERINT (2026-12-14): ketto sotet sav (info-sav, fejlec) es VILAGOS kategoria-sor, nem negy sotet; a narancs csak a fo muvelet (a kereso gombja, a "Termekeink" blokk
   * nem az); a menupontok mondatkezdok, 44 px magasak, a fokusz befele rajzolodik (az `overflow-x: auto` levagna). MI PIROSIT: ha a menusor ujra kek vagy a "Termekeink" narancs blokk lenne; ha a pontok
   * ujra nagybetusek, ritkitottak; ha a kereso gombja ujra narancs; ha a menupont 44 px alatt vagy kulso fokusszal maradna.
   */
  /** A FELSO SAV EGY SOR, KET ELEM (Picasso 72141, acrobot 72142): az A v2 fejlec az egy soros alakot kri; a regi negy elemes sav a regi fejlecben marad. */
  /**
   * TELEFONON A KERESO SAJAT SORBAN, TELJES SZELESSEGBEN (Picasso 72163, 390 px-en a mezo 50 px volt, a placeholder csonka): elol a logo, a fiok-jel, a kosar; alatta a kereso 46 px magasan; asztalin
   * egy sor, 72 px. MI PIROSIT: ha a fo sor nem torheto (`flex-wrap`); ha a kereso nem kerul a masodik sorba (`order-last` + `w-full basis-full`); ha a telefonos magassag 46 px alatt; ha asztalin nem all vissza egy sorra.
   */
  it("telefonon a kereső saját sorban, teljes szélességben áll (46 px); asztalin egy sor", () => {
    const sor =
      forras.match(
        /<div className="(mx-auto flex w-full max-w-\[1440px\] flex-wrap[^"]*)"/,
      )?.[1] ?? ""
    expect(sor).toContain("flex-wrap")
    expect(sor).toContain("small:flex-nowrap")
    expect(sor).toContain("small:h-[72px]")
    const kereso =
      forras.match(/role="search"\s+className="([^"]+)"/)?.[1] ?? ""
    // a logo tolja jobbra a fiok-jelet es a kosarat az elso sorban (telefonon)
    expect(forras).toMatch(
      /className="mr-auto flex shrink-0 items-center small:mr-0"/,
    )
    expect(kereso).toContain("order-last")
    expect(kereso).toContain("w-full basis-full")
    expect(kereso).toContain("h-[46px]")
    expect(kereso).toContain("small:order-none")
    expect(kereso).toContain("small:flex-1")
  })

  /**
   * A HAMBURGER A FEJLEC ELSO ELEME (a bal szelen), a kategoria-sor es a telefonos panel UGYANABBOL A pontlistabol, UGYANAZON a cel-fuggvenybol (`pontCel`) epul. MI PIROSIT: ha a panel kimaradna a fejlecbol; ha a logo ele
   * nem kerulne (a tab-sorrend es a vizualis sorrend a bal szelen kezdodik); ha a sor es a panel celja elterne (a masolt `??` lanc ujra megjelenne).
   */
  it("a hamburger-menü a logó előtt áll, a sor és a panel ugyanazt a cél-függvényt használja", () => {
    expect(forras).toMatch(/<TelefonMenu pontok=\{telefonPontok\} \/>/)
    expect(forras.indexOf("<TelefonMenu")).toBeLessThan(
      forras.indexOf('data-testid="uj-logo"'),
    )
    expect(forras).toContain("href: pontCel(pont)")
    expect(forras).toContain("href={pontCel(pont)}")
  })

  it("a felső sáv az egy soros alakot kapja", () => {
    expect(forras).toMatch(/<InfoSav s=\{s\} egySor \/>/)
  })

  it("a kategória-sor világos, a pontok mondatkezdők, 44 px-esek, a fókusz befelé rajzolódik; a narancs nem a kereső gombján és nem a Termékeink blokkon", () => {
    const menusor =
      forras.match(/data-testid="uj-menusor"[\s\S]*?<\/nav>/)?.[0] ?? ""
    expect(menusor.length).toBeGreaterThan(100)
    expect(forras).toMatch(
      /className="relative border-b border-tk-line bg-tk-surface text-tk-ink"/,
    )
    expect(menusor).not.toMatch(
      /uppercase|tracking-|bg-a2-ocean|bg-a2-orange|bg-tk-accent/,
    )
    const pont = forras.match(/const MENUPONT =\s*"([^"]+)"/)?.[1] ?? ""
    expect(pont).toContain("min-h-[var(--touch)]")
    expect(pont).toContain("focus-visible:outline-offset-[-3px]")
    expect(pont).toContain("text-nav")
    expect(pont).not.toMatch(/uppercase|tracking-\[/)
    const kereso =
      forras.match(
        /aria-label=\{kereso\}[\s\S]{0,40}|className="flex h-full w-12[^"]*"/,
      )?.[0] ?? ""
    expect(forras).not.toMatch(/h-full w-12 shrink-0[^"]*bg-a2-orange/)
    expect(kereso.length).toBeGreaterThan(0)
  })

  it("the dropdown is the desktop row's, the phone keeps plain links, and no sample card reaches the buyer", () => {
    expect(forras).toMatch(/className=\{`\$\{MENUPONT\} small:hidden`\}/)
    expect(forras).toMatch(
      /className="hidden shrink-0 self-stretch small:flex"\s+data-testid="uj-lenyilo-menu"/,
    )
    expect(forras).toMatch(/<KezdolapMenu\s+pontok=\{asztaliPontok\}/)
    expect(forras).toContain(
      "pont.kartya?.minta ? { ...pont, kartya: null } : pont",
    )
    // the panel hangs from the row's bar, outside its sideways scrolling box
    expect(forras).toContain(
      'className="relative border-b border-tk-line bg-tk-surface text-tk-ink"',
    )
  })
})
