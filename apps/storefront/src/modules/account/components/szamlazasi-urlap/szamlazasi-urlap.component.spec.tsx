import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/data/customer", () => ({ saveBilling: vi.fn() }))

const ceg = vi.hoisted(() => ({ kereses: vi.fn() }))
vi.mock("@lib/data/ceg-adat", () => ({
  cegAdatKereses: (...args: unknown[]) => ceg.kereses(...args),
}))

import SzamlazasiUrlap from "."

afterEach(() => cleanup())

/**
 * A SZAMLAZASI URLAP (257:134). MI PIROSIT: ha maganszemelynel is ker cegnevet
 * es adoszamot; ha a Cég valasztasa nem hozza elo oket; ha egy ceges cim nem
 * Cég valasztassal es kitoltott adoszammal nyilik.
 */
describe("a számlázási űrlap", () => {
  it("cím nélkül magánszemélyként nyílik, cég és adószám nélkül; a Cég előhozza őket", () => {
    render(<SzamlazasiUrlap cim={null} />)
    expect(
      (screen.getByTestId("tipus-maganszemely") as HTMLInputElement).checked,
    ).toBe(true)
    expect(screen.queryByLabelText("Cégnév")).toBeNull()
    expect(screen.queryByLabelText("Adószám")).toBeNull()

    fireEvent.click(screen.getByTestId("tipus-ceg"))
    expect(screen.getByLabelText("Cégnév").hasAttribute("required")).toBe(true)
    expect(screen.getByLabelText("Adószám").hasAttribute("required")).toBe(true)
  })

  it("céges címnél Cég választással és a mentett adatokkal nyílik", () => {
    render(
      <SzamlazasiUrlap
        cim={
          {
            id: "addr_1",
            company: "Minta Kft.",
            postal_code: "1111",
            city: "Budapest",
            address_1: "Minta utca 12.",
            metadata: { tax_id: "12345676-2-13" },
          } as never
        }
      />,
    )
    expect((screen.getByTestId("tipus-ceg") as HTMLInputElement).checked).toBe(
      true,
    )
    expect((screen.getByLabelText("Cégnév") as HTMLInputElement).value).toBe(
      "Minta Kft.",
    )
    expect((screen.getByLabelText("Adószám") as HTMLInputElement).value).toBe(
      "12345676-2-13",
    )
    expect((screen.getByLabelText("Város") as HTMLInputElement).value).toBe(
      "Budapest",
    )
  })

  /*
   * A TIPUST A REJTETT MEZO KULDI AZ ALLAPOTBOL. Élőben mérve: a React 19 az
   * action utan alaphelyzetbe allitja az urlapot, es a radio DOM-allapota
   * visszaugrott Magánszemélyre, mikozben a felulet Céget mutatott.
   */
  it("a beküldött típus a React-állapotot követi, nem a rádió DOM-állapotát", () => {
    const { container } = render(<SzamlazasiUrlap cim={null} />)
    const rejtett = () =>
      container.querySelector(
        'input[type="hidden"][name="tipus"]',
      ) as HTMLInputElement
    expect(rejtett().value).toBe("maganszemely")
    fireEvent.click(screen.getByTestId("tipus-ceg"))
    expect(rejtett().value).toBe("ceg")
    // A radiok nem a "tipus" nevet viselik, igy nem kuldenek masodik erteket.
    expect(
      container.querySelectorAll('input[type="radio"][name="tipus"]'),
    ).toHaveLength(0)
  })
})

const TALALAT = {
  status: "found" as const,
  nev: "NAV Kft.",
  cim: { iranyitoszam: "1135", varos: "Budapest", utca: "Teszt út 5." },
}
const gepel = async (ertek: string) => {
  fireEvent.change(screen.getByLabelText("Adószám"), {
    target: { value: ertek },
  })
  await act(async () => {
    await vi.advanceTimersByTimeAsync(700)
  })
}
const mezo = (cimke: string) => screen.getByLabelText(cimke) as HTMLInputElement

/**
 * A CEG ADATAI AZ ADOSZAMBOL, A FIOK SZAMLAZASI URLAPJAN (Balazs 2026-12-16 19:18, acrobot 75504). MI PIROSIT: ha a talalat nem toltene ki a cegnevet, az iranyitoszamot, a varost es az utcat; ha a vevo kezzel
 * irt cegnevere ra irna; ha a MI korabbi kitoltesunk egy masik szam talalatakor nem frissulne (a vevo nem irt bele); ha a mentett cim megnyitasakor (nem valtoztatott szam) kereses indulna; ha nem talalatnal
 * barmi kitoltodne vagy az "kitoltottuk" mondat megjelenne; ha magánszemélynel keresne.
 */
describe("a számlázási űrlap cégadat-kitöltése", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    ceg.kereses.mockReset().mockResolvedValue(TALALAT)
  })
  afterEach(() => vi.useRealTimers())

  it("fills the company name, postcode, city and street from a found company, and says so", async () => {
    render(<SzamlazasiUrlap cim={null} />)
    fireEvent.click(screen.getByTestId("tipus-ceg"))
    await gepel("10773381-2-44")
    expect(ceg.kereses).toHaveBeenCalledWith("10773381")
    expect(mezo("Cégnév").value).toBe("NAV Kft.")
    expect(mezo("Irányítószám").value).toBe("1135")
    expect(mezo("Város").value).toBe("Budapest")
    expect(mezo("Utca, házszám").value).toBe("Teszt út 5.")
    expect(screen.getByTestId("ceg-kitoltve").textContent).toContain(
      "kitöltöttük",
    )
  })

  it("never writes over what the visitor typed, but refreshes what it filled itself", async () => {
    render(<SzamlazasiUrlap cim={null} />)
    fireEvent.click(screen.getByTestId("tipus-ceg"))
    fireEvent.change(mezo("Város"), { target: { value: "Saját város" } })
    await gepel("10773381-2-44")
    expect(mezo("Város").value).toBe("Saját város")
    expect(mezo("Cégnév").value).toBe("NAV Kft.")
    // another company: the fields we filled follow, the typed one stays
    ceg.kereses.mockResolvedValue({
      ...TALALAT,
      nev: "Másik Zrt.",
      cim: { iranyitoszam: "1011", varos: "Budapest", utca: "Fő utca 1." },
    })
    await gepel("12345676-2-13")
    expect(mezo("Cégnév").value).toBe("Másik Zrt.")
    expect(mezo("Irányítószám").value).toBe("1011")
    expect(mezo("Város").value).toBe("Saját város")
  })

  it("a saved company address opens without a search, and a not-found fills nothing and says nothing", async () => {
    render(
      <SzamlazasiUrlap
        cim={
          {
            id: "addr_1",
            company: "Minta Kft.",
            postal_code: "1111",
            city: "Budapest",
            address_1: "Minta utca 12.",
            metadata: { tax_id: "12345676-2-13" },
          } as never
        }
      />,
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700)
    })
    expect(ceg.kereses).not.toHaveBeenCalled()
    ceg.kereses.mockResolvedValue({ status: "nincs" })
    await gepel("10773381-2-44")
    expect(mezo("Cégnév").value).toBe("Minta Kft.")
    expect(screen.queryByTestId("ceg-kitoltve")).toBeNull()
  })

  it("a private person's form does not search", async () => {
    render(<SzamlazasiUrlap cim={null} />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700)
    })
    expect(ceg.kereses).not.toHaveBeenCalled()
  })
})
