import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const kereses = vi.hoisted(() => vi.fn())
vi.mock("@lib/data/ceg-adat", () => ({
  cegAdatKereses: (...args: unknown[]) => kereses(...args),
}))

import { CEGADAT_KESLELTETES_MS, useCegKereses } from "./use-ceg-kereses"

const TALALAT = {
  status: "found" as const,
  nev: "Minta Kft.",
  cim: { iranyitoszam: "1111", varos: "Budapest", utca: "Minta utca 7." },
}
const JO = "10773381-2-44"

function Proba({
  adoszam,
  aktiv = true,
  onTalalat,
}: {
  adoszam: string
  aktiv?: boolean
  onTalalat: (t: unknown) => void
}) {
  useCegKereses(adoszam, aktiv, onTalalat)
  return null
}

const kivar = async (ms = CEGADAT_KESLELTETES_MS + 50) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  kereses.mockReset().mockResolvedValue(TALALAT)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/**
 * A CEG KERESESE A MEZO MELLETT (acrobot 75504). MI PIROSIT: ha a mar beirt (mentett, kosaron allo) szamra a lap megnyitasakor kereses indulna (a vevo nem irt semmit, egy hivas elfogy); ha gepeles kozben
 * (a keses lejarta elott) keresne; ha egy felig beirt vagy elgepelt szamra keresne; ha ugyanarra a szamra ketszer keresne (a vevo javitasat egy ujabb talalat felulirna); ha nem talalatnal is visszahivna; ha
 * `aktiv` hamisan is keresne; ha egy megszunt mezo (kilepett oldal) talalata meg kezelodne.
 */
describe("useCegKereses", () => {
  it("does not search for the number the form already opened with", async () => {
    const be = vi.fn()
    render(<Proba adoszam={JO} onTalalat={be} />)
    await kivar()
    expect(kereses).not.toHaveBeenCalled()
    expect(be).not.toHaveBeenCalled()
  })

  it("searches once the visitor changes it to a well-formed number, after the delay, and calls back with the company", async () => {
    const be = vi.fn()
    const { rerender } = render(<Proba adoszam="" onTalalat={be} />)
    rerender(<Proba adoszam={JO} onTalalat={be} />)
    await kivar(CEGADAT_KESLELTETES_MS - 100)
    expect(kereses).not.toHaveBeenCalled()
    await kivar(200)
    expect(kereses).toHaveBeenCalledWith("10773381")
    expect(be).toHaveBeenCalledWith(TALALAT)
  })

  it("typing: only the last well-formed state searches (the delay restarts)", async () => {
    const be = vi.fn()
    const { rerender } = render(<Proba adoszam="" onTalalat={be} />)
    for (const reszlet of ["1077", "10773381", "10773381-2", JO]) {
      rerender(<Proba adoszam={reszlet} onTalalat={be} />)
      await kivar(100)
    }
    await kivar()
    expect(kereses).toHaveBeenCalledTimes(1)
    expect(be).toHaveBeenCalledTimes(1)
  })

  it("a malformed number does not search", async () => {
    const be = vi.fn()
    const { rerender } = render(<Proba adoszam="" onTalalat={be} />)
    for (const rossz of ["10773382", "1077338", "abcdefgh"]) {
      rerender(<Proba adoszam={rossz} onTalalat={be} />)
      await kivar()
    }
    expect(kereses).not.toHaveBeenCalled()
  })

  it("the same number is searched once; a different one searches again", async () => {
    const be = vi.fn()
    const { rerender } = render(<Proba adoszam="" onTalalat={be} />)
    rerender(<Proba adoszam={JO} onTalalat={be} />)
    await kivar()
    rerender(<Proba adoszam="10773381" onTalalat={be} />)
    await kivar()
    expect(kereses).toHaveBeenCalledTimes(1)
    rerender(<Proba adoszam="12345676" onTalalat={be} />)
    await kivar()
    expect(kereses).toHaveBeenCalledTimes(2)
  })

  it("calls back only on a found company", async () => {
    const be = vi.fn()
    kereses.mockResolvedValue({ status: "nincs" })
    const { rerender } = render(<Proba adoszam="" onTalalat={be} />)
    rerender(<Proba adoszam={JO} onTalalat={be} />)
    await kivar()
    expect(kereses).toHaveBeenCalled()
    expect(be).not.toHaveBeenCalled()
  })

  it("inactive: no search; unmounted before the answer: no callback", async () => {
    const be = vi.fn()
    const { rerender, unmount } = render(
      <Proba adoszam="" aktiv={false} onTalalat={be} />,
    )
    rerender(<Proba adoszam={JO} aktiv={false} onTalalat={be} />)
    await kivar()
    expect(kereses).not.toHaveBeenCalled()
    rerender(<Proba adoszam={JO} aktiv onTalalat={be} />)
    await kivar(CEGADAT_KESLELTETES_MS - 100)
    unmount()
    await kivar()
    expect(be).not.toHaveBeenCalled()
  })
})
