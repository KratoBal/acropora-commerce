import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import SkeletonCartPage from "./index"

afterEach(cleanup)

/**
 * A KOSAR VAZA NEM LOGHAT KI MOBILON (Lighthouse-visszameres, 2026-12-16).
 *
 * Az ot oszlopos vaz-tabla 536 px szeles. 412 px-es mobil nezetben a lap
 * kicsinyitve rajzolodott, amig a kosar meg nem jott, es a szerveren rajzolt
 * suti-sav a valtaskor elugrott: a kosar CLS-e 0,001-rol 0,214-re nott. A
 * staging lapon merve, a tabla szulojenek vizszintes vagasaval a CLS 0,001.
 *
 * MI PIROSIT: ha a tabla tarolojarol lekerul a vizszintes vagas, vagy a tabla
 * kikerul belole. A jsdom nem szamol elrendezest, ezert ez az osztalyt meri;
 * a hatast a staging-meres adja (Lighthouse, 5 futas).
 */
describe("a kosár váza mobilon", () => {
  it("a tábla vízszintesen levágott tárolóban áll", () => {
    render(<SkeletonCartPage />)

    const tarolo = screen.getByTestId("skeleton-cart-items")
    expect(tarolo).toHaveClass("overflow-x-hidden")
    expect(tarolo.querySelector("table")).not.toBeNull()
  })
})
