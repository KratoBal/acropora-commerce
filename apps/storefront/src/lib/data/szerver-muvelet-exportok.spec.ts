import { readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * A `"use server"` FAJLBAN MINDEN EXPORTNAK ASZINKRON FUGGVENYNEK (vagy tipusnak) KELL LENNIE (a #1128 elso CI-futasa: "Server Actions must be async functions": az eles build elbukott, mert egy szinkron
 * segedet is exportaltam). A helyi kapuk nem futtatjak a buildet (futo Medusa kell hozza), a tesztek zoldek voltak: ezt a hibat egyedul a CI-build latta. Ez a teszt a FORRAST olvassa, es minden
 * `"use server"` fajl exportjait megnezi. MI PIROSIT: egy `export const`, egy nem aszinkron `export function`, egy `export class` vagy `export default` nem aszinkron fuggveny egy ilyen fajlban.
 */
const KOZ = join(__dirname, "..", "..")

function fajlok(mappa: string, ki: string[] = []): string[] {
  for (const nev of readdirSync(mappa)) {
    if (nev === "node_modules" || nev === ".next") continue
    const ut = join(mappa, nev)
    if (statSync(ut).isDirectory()) fajlok(ut, ki)
    else if (/\.(ts|tsx)$/.test(nev) && !/\.(spec|test)\./.test(nev))
      ki.push(ut)
  }
  return ki
}

/**
 * A tiltott exportok sorai: minden `export`, ami nem `async function`, nem `type`/`interface`, nem tipus-ujraexport, es nem `export const nev = async ...` (az `async` a
 * soron vagy a kovetkezo ketton belul all: a tobbsoros alak is).
 */
export function tiltottExportok(forras: string): string[] {
  const hibak: string[] = []
  const sorok = forras.split("\n")
  sorok.forEach((sor, i) => {
    if (!/^export\s/.test(sor)) return
    if (/^export\s+async\s+function\s/.test(sor)) return
    if (/^export\s+(type|interface)\s/.test(sor)) return
    if (/^export\s+type\s*\{/.test(sor)) return
    if (
      /^export\s+const\s+\w+/.test(sor) &&
      /\basync\b/.test(sorok.slice(i, i + 3).join(" "))
    )
      return
    hibak.push(sor.trim().slice(0, 100))
  })
  return hibak
}

describe("a szerver-muvelet fajlok exportjai", () => {
  const szerverFajlok = fajlok(KOZ).filter((f) =>
    /^\s*["']use server["']/.test(
      readFileSync(f, "utf8").replace(
        /^\s*\/\/.*\n|^\s*\/\*[\s\S]*?\*\/\s*/gm,
        "",
      ),
    ),
  )

  it("finds the server-action files (so the check below is not an empty loop)", () => {
    expect(szerverFajlok.length).toBeGreaterThan(10)
  })

  it('every export of a "use server" file is an async function or a type', () => {
    const hibak = szerverFajlok.flatMap((f) =>
      tiltottExportok(readFileSync(f, "utf8")).map(
        (sor) => `${f.replace(KOZ, "src")}: ${sor}`,
      ),
    )
    expect(hibak).toEqual([])
  })

  it("the check itself sees a synchronous export, a const and a class (the broken shape of #1128)", () => {
    expect(tiltottExportok("export const x = 1")).toHaveLength(1)
    expect(tiltottExportok("export const f = async () => 1")).toHaveLength(0)
    expect(tiltottExportok("export const f =\n  async () => 1")).toHaveLength(0)
    expect(tiltottExportok("export function f() {}")).toHaveLength(1)
    expect(tiltottExportok("export class C {}")).toHaveLength(1)
    expect(tiltottExportok("export default function f() {}")).toHaveLength(1)
    expect(tiltottExportok("export async function f() {}")).toHaveLength(0)
    expect(
      tiltottExportok("export type T = string\nexport interface I {}"),
    ).toHaveLength(0)
  })
})
