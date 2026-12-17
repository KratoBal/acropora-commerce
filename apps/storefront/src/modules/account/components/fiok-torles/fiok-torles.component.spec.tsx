import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const muveletek = vi.hoisted(() => ({ deleteAccount: vi.fn() }))
vi.mock("@lib/data/customer", () => muveletek)
vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))

import FiokTorles from "."
import { fiokTorlesHibaKod } from "@lib/util/fiok-torles"

afterEach(() => {
  cleanup()
  muveletek.deleteAccount.mockReset()
})

/**
 * A FIOK TORLESE (Balazs 4. levelszovege, 2026-12-17). MI PIROSIT: ha a torles egy kattintasra elindul (a vegleges gomb csak a megnyitott
 * panelen all); ha a panel nem mondja ki, mi marad es mi vesz el; ha a beirt szo nem kotelezo, vagy a jelszo mezo nem jelszo tipusu; ha a
 * backend hibaja nem a sajat mondataval latszik; ha a nyelvi szegmens nem megy at az urlappal.
 */
describe("a fiók törlése", () => {
  it("zárva csak a nyitó gomb áll, végleges törlés nincs", () => {
    render(<FiokTorles />)
    expect(screen.getByRole("heading").textContent).toBe("Fiók törlése")
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Fiók törlése",
    ])
    expect(screen.queryByTestId("fiok-torles-vegleges")).toBeNull()
  })

  it("nyitva kimondja a következményeket, és a szó kötelező, a jelszó jelszó típusú", () => {
    render(<FiokTorles />)
    fireEvent.click(screen.getByTestId("fiok-torles-nyitas"))
    const kovetkezmenyek =
      screen.getByTestId("fiok-torles-kovetkezmenyek").textContent ?? ""
    for (const resz of [
      "8 évig",
      "hűségpontjaid elvesznek",
      "hírlevélről",
      "Google",
      "nem vonható vissza",
    ])
      expect(kovetkezmenyek).toContain(resz)
    const szo = screen.getByLabelText(
      "A megerősítéshez írd be: TÖRLÉS",
    ) as HTMLInputElement
    expect(szo.required).toBe(true)
    const jelszo = screen.getByLabelText("Jelenlegi jelszó") as HTMLInputElement
    expect(jelszo.type).toBe("password")
    expect(jelszo.required).toBe(false)
    fireEvent.click(screen.getByTestId("fiok-torles-megse"))
    expect(screen.queryByTestId("fiok-torles-urlap")).toBeNull()
  })

  it("a backend hibáját a saját mondatával mutatja, és a nyelvi szegmenst is elküldi", async () => {
    muveletek.deleteAccount.mockResolvedValue({
      state: "error",
      error: "password_wrong",
    })
    render(<FiokTorles />)
    fireEvent.click(screen.getByTestId("fiok-torles-nyitas"))
    fireEvent.change(screen.getByLabelText("A megerősítéshez írd be: TÖRLÉS"), {
      target: { value: "TÖRLÉS" },
    })
    fireEvent.change(screen.getByLabelText("Jelenlegi jelszó"), {
      target: { value: "rossz" },
    })
    await act(async () => {
      fireEvent.submit(screen.getByTestId("fiok-torles-urlap"))
    })
    expect(muveletek.deleteAccount).toHaveBeenCalledTimes(1)
    const urlap = muveletek.deleteAccount.mock.calls[0]![1] as FormData
    expect(urlap.get("page_segment")).toBe("hu")
    expect(urlap.get("confirmation")).toBe("TÖRLÉS")
    expect(screen.getByTestId("fiok-torles-hiba").textContent).toBe(
      "A jelszó nem jó.",
    )
  })

  it("a backend mondataiból a felület kódja", () => {
    expect(fiokTorlesHibaKod(new Error("Confirmation word is incorrect"))).toBe(
      "word_wrong",
    )
    expect(fiokTorlesHibaKod(new Error("Current password is required"))).toBe(
      "password_required",
    )
    expect(fiokTorlesHibaKod(new Error("Current password is incorrect"))).toBe(
      "password_wrong",
    )
    expect(fiokTorlesHibaKod(new Error("Too many attempts"))).toBe(
      "too_many_attempts",
    )
    expect(fiokTorlesHibaKod(new Error("boom"))).toBe("generic")
  })
})
