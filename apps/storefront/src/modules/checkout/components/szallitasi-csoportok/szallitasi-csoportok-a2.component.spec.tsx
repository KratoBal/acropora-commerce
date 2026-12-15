import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { szerverFa } from "@lib/teszt/szerver-fa"

import SzallitasiCsoportok from "./index"

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

const tetel = (id: string) => ({
  id,
  product_title: `Termék ${id}`,
  quantity: 1,
  total: 1000,
})
const kosar = (tetelek: string[]) =>
  ({
    currency_code: "huf",
    items: tetelek.map(tetel),
    shipping_address: {
      address_1: "Minta utca 12.",
      postal_code: "1111",
      city: "Budapest",
      country_code: "hu",
    },
    shipping_methods: [{ name: "GLS házhozszállítás", total: 3500, data: {} }],
  }) as never

const rajzol = async (tetelek: string[], bolti: string[] = []) =>
  render(
    await szerverFa(
      <SzallitasiCsoportok
        cart={kosar(tetelek)}
        boltiTetelek={bolti}
        countryCode="hu"
      />,
    ),
  )

/**
 * A SZALLITASI CSOPORTOK AZ A v2 KAPCSOLO MOGOTT (Picasso 73067). MI PIROSIT: ha egy csoportnal az A v2 kartyajanak cime "Szallitasi csoportok", vagy a csoport cimkeje "1."-gyel indul; ha ket csoportnal az
 * A v2-ben is a szamozas es a "Szallitasi csoportok" cim kimarad (a szam ott jelent valamit); ha a kapcsolo nelkuli oldal valtozna (ott az "1." egy csoportnal is megmarad).
 */
describe("a szállítási csoportok címe és számozása", () => {
  it("without the switch: 'Szállítási csoportok' and '1.' even for one group", async () => {
    await rajzol(["a"])
    expect(screen.getByText("Szállítási csoportok")).toBeTruthy()
    expect(screen.getByTestId("szallitasi-csoport").textContent).toContain(
      "1. Kiszállítás",
    )
  })

  it("with the switch and ONE group: the card is 'Szállítás' and the label has no number", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    await rajzol(["a"])
    expect(screen.queryByText("Szállítási csoportok")).toBeNull()
    expect(screen.getByTestId("szallitasi-csoportok").textContent).toContain(
      "Szállítás",
    )
    const csoport = screen.getByTestId("szallitasi-csoport").textContent ?? ""
    expect(csoport).toContain("Kiszállítás")
    expect(csoport).not.toContain("1.")
  })

  it("with the switch and TWO groups: the numbering and the plural title stay", async () => {
    vi.stubEnv("ACROPORA_A2_AKTIV", "true")
    await rajzol(["a", "b"], ["b"])
    expect(screen.getByText("Szállítási csoportok")).toBeTruthy()
    const csoportok = screen
      .getAllByTestId("szallitasi-csoport")
      .map((c) => c.textContent ?? "")
    expect(csoportok[0]).toContain("1. Kiszállítás")
    expect(csoportok[1]).toContain("2. Élőállat")
  })
})
