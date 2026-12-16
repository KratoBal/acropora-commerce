import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const SRC = join(__dirname, "..")
const read = (p: string) => readFileSync(join(SRC, p), "utf8")
/*
  A MASODIK KOR (picasso 74871, 2026-12-15): a Megnezem gomb mobilon 38 volt, a rendezes-valaszto 42, a lapozo pottyok 28 szelesek. MI PIROSIT: ha a
  gomb magassaga ujra 38; ha a valaszto nem a --touch magassagu; ha a pontty erintesi terulete (a before elem 44 x 44) elvesz, vagy a pontty-sor elveszti a
  sortorest (a szelesebb sor 390 px-en tulcsordulna).
*/
describe("erintesi celok, masodik kor", () => {
  it("a Megnezem gomb minden szelessegen 44 px", () => {
    const f = read("modules/categories/templates/commerce/elo-allat-kartya.tsx")
    expect(f).toContain('"h-[44px] text-[13px] small:text-[14px] "')
    expect(f).not.toContain("h-[38px]")
  })
  it("a rendezes-valaszto az A2 nezetben --touch magas, a keretet is magaban foglalva", () => {
    expect(
      read("modules/categories/templates/commerce/rendezes.tsx"),
    ).toContain("my-[-1px] h-[var(--touch)]")
  })
  it("a lapozo pontty 44 x 44-es erintesi teruletet kap, a sor sortorest", () => {
    const f = read("modules/uj-kezdolap/carousel/index.tsx")
    expect(f).toContain("before:h-11 before:w-11")
    expect(f).toContain("mx-1 flex h-11 w-7")
    expect(f).toContain("mt-3 flex flex-wrap items-center justify-center gap-2")
    // picasso 74880: 390 px-en a sor 381 px (358 a hely), ezert a Szunet gomb a masodik sorba KOZEPRE kerul, a nyilak a pottyok ket oldalan maradnak;
    // 480 px-tol egy sorban all
    expect(f).toContain(
      "order-last flex w-full justify-center min-[480px]:order-none min-[480px]:w-auto",
    )
  })
})
