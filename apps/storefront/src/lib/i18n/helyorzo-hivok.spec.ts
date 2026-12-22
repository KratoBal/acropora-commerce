import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, it } from "vitest"

import { en } from "./dictionary/en"
import { hu } from "./dictionary/hu"
import { helyorzosKulcsok } from "./helyorzo"

/**
 * KITOLTETLEN JOGI SZOVEG NEM MEHET KI A KIRAKATRA (atallasi terv E6, acrobot 77687). A szotar nehany jogi szovege `[KITÖLTENDŐ: ...]` (angolul `[TO BE FILLED IN: ...]`) jelolest hordoz; a vevo nem latja, mert a megjelenites
 * a `helyorzoNelkul`-on at rajzolja ki (`helyorzo.ts`). Ez az ŐR a masik felet fogja meg: ha egy helyorzos kulcsot valaki a `helyorzoNelkul` NELKUL ker el (egy uj hivohely, egy atnevezes, egy masolt mondat), a jeloles NYERSEN
 * kerulne a vevo ele, es semmi nem pirosodna (az a teszt, ami a segedet vizsgalja, a hivasat nem latja).
 *
 * MI PIROSIT: egy helyorzos kulcs hivasa, ami nem `helyorzoNelkul(t("kulcs"...` alaku; egy helyorzos kulcs, amit az orzo nem talal a forrasban sehol (az atnevezett kulcs nyomtalanul elveszne az orzo szemebol); ha az orzo a sajat
 * proba-szovegen nem lat (a tiszta hivokereso nyers hivast nem jelez, vagy burkoltat nyersnek jelez).
 *
 * AMIT NEM LAT: a kulcsot, amit valtozobol vagy sablonszovegbol (`t(\`guestOrder.${x}\`)`) rakunk ossze; azt az orzo nem tudja kovetni. A helyorzos kulcsok ma fix, irott kulccsal szerepelnek.
 */
const SRC = join(__dirname, "../..")

const forrasok = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? forrasok(join(dir, e.name))
      : /\.tsx?$/.test(e.name) && !/\.spec\.tsx?$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  )

/** A szotar maga, es a segedje: itt a kulcs vagy a szoveg nyersen all, ez nem hivohely. */
const KIVETEL = new Set([
  "lib/i18n/dictionary/hu.ts",
  "lib/i18n/dictionary/en.ts",
  "lib/i18n/helyorzo.ts",
])

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** Egy forras helyorzos kulcsra mutato hivasai: a sorszamuk es hogy burkoltak-e (`helyorzoNelkul(<fuggveny>("kulcs"`). */
const hivasok = (forras: string, kulcsok: readonly string[]) =>
  kulcsok.flatMap((kulcs) => {
    const idezett = new RegExp(`["'\`]${escape(kulcs)}["'\`]`, "g")
    const burkolt = new RegExp(
      `helyorzoNelkul\\(\\s*[A-Za-z_$][\\w$.]*\\(\\s*["'\`]${escape(kulcs)}["'\`]`,
    )
    return Array.from(forras.matchAll(idezett)).map((m) => ({
      kulcs,
      sor: forras.slice(0, m.index).split("\n").length,
      burkolt: burkolt.test(
        forras.slice(
          Math.max(0, (m.index ?? 0) - 80),
          (m.index ?? 0) + m[0].length,
        ),
      ),
    }))
  })

const KULCSOK = Array.from(
  new Set([...helyorzosKulcsok(hu), ...helyorzosKulcsok(en)]),
)

describe("a helyorzos szotar-kulcsok csak a helyorzoNelkul-on at jutnak a vevo ele", () => {
  const fajlok = forrasok(SRC).filter((f) => !KIVETEL.has(relative(SRC, f)))
  const osszes = fajlok.flatMap((f) =>
    hivasok(readFileSync(f, "utf8"), KULCSOK).map((h) => ({
      fajl: relative(SRC, f),
      ...h,
    })),
  )

  it("minden helyorzos kulcs minden hivasa burkolt", () => {
    expect(
      osszes
        .filter((h) => !h.burkolt)
        .map((h) => `${h.fajl}:${h.sor} ${h.kulcs}`),
    ).toEqual([])
  })

  it("az orzo lat: a ma ismert negy kulcs megvan, es mindegyiket kirajzolja valami", () => {
    // ma 4 kulcs (murena K9, 2026-12-18): privacyNote, problem.liveNote, withdrawal.intro, withdrawal.liveAnimal.
    // Ha a szam no, uj helyorzo kerult a szotarba: a hivasa a fenti ellenorzesen at kell menjen. Ha csokken, egy szoveg kitoltott: itt igazitsd.
    expect([...KULCSOK].sort()).toEqual([
      "guestOrder.privacyNote",
      "guestOrder.problem.liveNote",
      "guestOrder.withdrawal.intro",
      "guestOrder.withdrawal.liveAnimal",
    ])
    for (const kulcs of KULCSOK)
      expect(osszes.some((h) => h.kulcs === kulcs && h.burkolt)).toBe(true)
  })

  it("a hivokereso a sajat proba-szovegen: nyers hivast jelez, burkoltat nem (tobb sorra torve sem)", () => {
    const kulcs = ["guestOrder.privacyNote"]
    const nyers = 'const x = t("guestOrder.privacyNote")'
    const burkolt =
      'const x = helyorzoNelkul(t("guestOrder.privacyNote"), { allitas: true })'
    const toretten =
      'helyorzoNelkul(\n  t(\n    "guestOrder.privacyNote",\n  ),\n)'
    expect(hivasok(nyers, kulcs).map((h) => h.burkolt)).toEqual([false])
    expect(hivasok(burkolt, kulcs).map((h) => h.burkolt)).toEqual([true])
    expect(hivasok(toretten, kulcs).map((h) => h.burkolt)).toEqual([true])
    // egy MASIK kulcs burkolt hivasa nem fedi a nyers hivast
    const kevert =
      'helyorzoNelkul(t("guestOrder.withdrawal.intro")) && t("guestOrder.privacyNote")'
    expect(hivasok(kevert, kulcs).map((h) => h.burkolt)).toEqual([false])
  })
})
