import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import HibaHatar from "./error"

/**
 * A `LocalizedClientLink` a `useParams`-bol veszi az orszag-kodot, es router-
 * kontextus nelkul `null`-t kap. Ugyanaz a mock-alak, amit a repo mar hasznal
 * (stock-state, valodi-tartalom, empty-cart-message).
 */
const params = vi.hoisted(() => ({ countryCode: "hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => params,
}))

afterEach(() => {
  cleanup()
  params.countryCode = "hu"
})

/**
 * AMIT EZ A KESZLET MER, ES AMIT NEM.
 *
 * MERI: hogy a komponens magyarul jelenik meg, hogy az ujraprobalas TENYLEG a
 * Next.js `reset` fuggvenyet hivja, es hogy a hibauzenet MAGA nem kerul a lapra.
 *
 * NEM MERI: hogy a Next.js ezt a fajlt hasznalja hatarkent. Az keretrendszer-
 * konvencio (a szegmens mappajaban allo `error.tsx`), nem futasidoben eldontheto
 * allitas -- egy teszt, ami ezt allitana, a konvenciot ismetelne, nem merne.
 */
const hiba = () =>
  Object.assign(new Error("belso reszlet, ami NEM mehet a lapra"), {
    digest: "abc123",
  })

describe("a nyilvanos lapok hiba-hatara", () => {
  it("magyarul jelenik meg, es visszavezeto utat kinal", () => {
    render(<HibaHatar error={hiba()} reset={vi.fn()} />)

    expect(screen.getByText("Hiba történt")).toBeTruthy()
    expect(
      screen.getByText(/Az oldal betöltése közben hiba történt/),
    ).toBeTruthy()
    expect(screen.getByText("Vissza a főoldalra")).toBeTruthy()
    expect(screen.getByText("Termékek")).toBeTruthy()
  })

  /**
   * A LINKEK NEM A MEDUSA UI KEKJEIT VISELIK (K19 kontraszt-meres, 2026-12-16): a `text-ui-fg-interactive` a feher hatteren 3,56:1 volt 14 px szovegen
   * (4,5 kell). MI PIROSIT: ha az ujraprobalas vagy a ket link ismet a kek szinosztalyt kapja.
   */
  it("a linkek a bolt link-osztalyat viselik, nem a kek UI-szint", () => {
    render(<HibaHatar error={hiba()} reset={vi.fn()} />)
    for (const el of [
      screen.getByTestId("hiba-ujraprobalas"),
      screen.getByText("Vissza a főoldalra").closest("a")!,
      screen.getByText("Termékek").closest("a")!,
    ]) {
      expect(el.className).toContain("text-tk-ink")
      expect(el.className).not.toContain("text-ui-fg-interactive")
    }
  })

  /**
   * A `reset` A NEXT.JS SAJAT UJRAPROBALASA. Ha a gomb nem ezt hivja, a lap
   * ugyanugy kinez, es a vevo hiaba kattint -- nema hiba.
   */
  it("az ujraprobalas a reset fuggvenyt hivja", () => {
    const reset = vi.fn()
    render(<HibaHatar error={hiba()} reset={reset} />)

    fireEvent.click(screen.getByTestId("hiba-ujraprobalas"))

    expect(reset).toHaveBeenCalledTimes(1)
  })

  /**
   * A HIBAUZENET NEM KERUL A LAPRA. Belso reszletet hordozhat (utvonal,
   * lekerdezes, azonosito), es a vevo szamara semmit nem mond. Ez az allitas
   * NEM a mai szoveget rogziti, hanem a hatart: ha valaki egyszer kiirja a
   * `error.message`-t, ez pirosodik.
   */
  it("a hibauzenetet NEM irja ki a vevonek", () => {
    render(<HibaHatar error={hiba()} reset={vi.fn()} />)

    expect(screen.queryByText(/belso reszlet/)).toBeNull()
    expect(screen.queryByText(/abc123/)).toBeNull()
  })

  /**
   * AZ ANGOL BOLTBAN ANGOLUL ALL (acrobot, 2026-12-03). A szoveg a szotarbol jon (`errorPage.*`), a nyelvet az oldal utvonala adja.
   * MI PIROSIT: ha a hibaoldal az angol boltban is magyarul jelenik meg; ha az angol valtozat eltunteti a visszavezeto utat; ha az
   * ujraprobalas angolul nem a `reset`-et hivja.
   */
  it("az angol boltban angolul jelenik meg, magyar szo nelkul, es az ujraprobalas mukodik", () => {
    params.countryCode = "en-hu"
    const reset = vi.fn()
    render(<HibaHatar error={hiba()} reset={reset} />)

    expect(screen.getByText("Something went wrong")).toBeTruthy()
    expect(
      screen.getByText("Something went wrong while loading the page."),
    ).toBeTruthy()
    expect(screen.getByText("Try again")).toBeTruthy()
    expect(screen.getByText("Back to the home page")).toBeTruthy()
    expect(screen.getByText("Products")).toBeTruthy()
    expect(screen.queryByText(/Hiba|Próbáld|főoldal|Termékek/)).toBeNull()

    fireEvent.click(screen.getByTestId("hiba-ujraprobalas"))
    expect(reset).toHaveBeenCalledTimes(1)
  })
})

/*
  A LAP EGY KORABBI KIRAKAT-VALTOZATROL JOTT (V2, merve 2026-12-17: a regi cim-lap bekuldese 409, "Server Action ... was not found").
  MI PIROSIT: ha ilyenkor a lap az altalanos hibat mondja; ha a gomb a `reset`-et hivja (az a regi buildben marad), nem a teljes
  ujratoltest; ha egy kozonseges hiba is az ujratoltest kinalja.
*/
describe("a hiba-hatar elavult lapnal", () => {
  it("kimondja, hogy a webshop frissult, es teljes ujratoltest kinal", () => {
    const reset = vi.fn()
    const reload = vi.fn()
    const eredeti = window.location
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...eredeti, reload },
    })
    try {
      render(
        <HibaHatar
          error={Object.assign(
            new Error('Server Action "60001253" was not found on the server.'),
            { digest: undefined },
          )}
          reset={reset}
        />,
      )
      expect(screen.getByRole("heading")).toHaveTextContent(
        "A webshop közben frissült",
      )
      fireEvent.click(screen.getByTestId("hiba-ujraprobalas"))
      expect(reload).toHaveBeenCalledTimes(1)
      expect(reset).not.toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: eredeti,
      })
    }
    cleanup()
    const reset2 = vi.fn()
    render(<HibaHatar error={hiba()} reset={reset2} />)
    fireEvent.click(screen.getByTestId("hiba-ujraprobalas"))
    expect(reset2).toHaveBeenCalledTimes(1)
  })
})
