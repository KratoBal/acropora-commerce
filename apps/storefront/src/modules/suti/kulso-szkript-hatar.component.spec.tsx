import { cleanup, render } from "@testing-library/react"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

let utvonal = "/hu"
const { ujratolt } = vi.hoisted(() => ({ ujratolt: vi.fn() }))
vi.mock("next/navigation", () => ({ usePathname: () => utvonal }))
vi.mock("@lib/util/teljes-navigacio", () => ({
  ujratolt,
  teljesNavigacio: vi.fn(),
}))

import { kulsoSzkriptBetoltve } from "@lib/util/kulso-szkript"

import KulsoSzkriptHatar from "./kulso-szkript-hatar"

/*
  WHAT TURNS THIS RED: the checkout reached by a server redirect or the back button staying in a document where an outside script already runs; a page
  reloaded although nothing runs in it, or although the script may be there; the boundary missing from the root layout.
*/
beforeEach(() => {
  ujratolt.mockReset()
  utvonal = "/hu/store"
})
afterEach(() => {
  cleanup()
  delete (window as { __acrKulsoSzkript?: unknown }).__acrKulsoSzkript
})

describe("a zárt lap új dokumentumban", () => {
  it("nyitott lapról zártra váltva egyszer újratölt; nyitott lapok között nem", () => {
    kulsoSzkriptBetoltve("merokod")
    const { rerender } = render(<KulsoSzkriptHatar />)
    utvonal = "/hu/cart"
    rerender(<KulsoSzkriptHatar />)
    expect(ujratolt).not.toHaveBeenCalled()
    utvonal = "/hu/checkout"
    rerender(<KulsoSzkriptHatar />)
    rerender(<KulsoSzkriptHatar />)
    expect(ujratolt).toHaveBeenCalledTimes(1)
  })

  it("külső szkript nélküli dokumentumban semmi nem töltődik újra", () => {
    utvonal = "/hu/checkout"
    const { rerender } = render(<KulsoSzkriptHatar />)
    utvonal = "/hu/account"
    rerender(<KulsoSzkriptHatar />)
    expect(ujratolt).not.toHaveBeenCalled()
  })

  it("a gyökér layoutban áll", () => {
    expect(
      readFileSync(join(__dirname, "../../app/layout.tsx"), "utf-8"),
    ).toMatch(/<body>[\s\S]*<KulsoSzkriptHatar \/>[\s\S]*<main/)
  })
})
