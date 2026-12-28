import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { fireEvent } from "@testing-library/dom"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
vi.mock("@lib/data/csomagpont", () => ({
  searchFoxpostPickupPoints: vi.fn(),
  searchGlsPickupPoints: vi.fn(),
}))

import { A2Provider } from "@modules/common/a2-context"

import CsomagpontValaszto from "./index"

afterEach(cleanup)

const PONT = {
  id: "p1",
  name: "Teszt automata",
  address: "Teszt utca 1.",
  zip: "1051",
  city: "Budapest",
  variant: "Csomagautomata",
}

const LETILTOTT = {
  ...PONT,
  id: "p2",
  name: "Üzemen kívüli automata",
  nem_valaszthato: true,
  figyelmeztetes: "Átmenetileg nem elérhető.",
}

const rajzol = async (a2: boolean) => {
  render(
    <A2Provider ertek={a2}>
      <CsomagpontValaszto
        szolgaltato="GLS"
        kereso={async () => ({
          elerheto: true,
          pontok: [PONT, LETILTOTT],
          talalat: 2,
        })}
        onValaszt={() => {}}
      />
    </A2Provider>,
  )
  fireEvent.change(screen.getByTestId("csomagpont-kereses"), {
    target: { value: "1051" },
  })
  fireEvent.click(screen.getByTestId("csomagpont-kereses-gomb"))
  await waitFor(() => screen.getAllByTestId("csomagpont"))
}

/**
 * A CSOMAGPONT-VALASZTO AZ A v2 KAPCSOLO MOGOTT (Picasso 72867: pontvalasztok). MI PIROSIT: ha a kapcsolo nelkuli valaszto valtozna; ha az A v2 kereso mezeje nem a pénztar mezo-megjelenese (44 px, 3:1 keret,
 * gyuru); ha a talalati sor nem lekerekitett mezo-keretes gomb; ha a pont tipusa nagybetus ritkitott marad; ha a kereso gombja nem a kozos masodlagos gomb.
 */
describe("a csomagpont-választó", () => {
  it("without the switch: the old fields and the uppercase type label", async () => {
    await rajzol(false)
    expect(screen.getByTestId("csomagpont-kereses").className).toContain(
      "border-ui-border-base",
    )
    expect(screen.getAllByTestId("csomagpont-tipus")[0].className).toContain(
      "uppercase",
    )
  })

  it("with the switch: the field look, the rounded result row, the sentence-case type, the shared secondary button", async () => {
    await rajzol(true)
    const mezo = screen.getByTestId("csomagpont-kereses").className.split(" ")
    for (const o of [
      "h-[var(--touch)]",
      "rounded-[var(--r-btn)]",
      "border-tk-field",
      "focus-visible:outline-[3px]",
    ])
      expect(mezo).toContain(o)
    const sor = screen.getAllByTestId("csomagpont")[0].className.split(" ")
    expect(sor).toContain("rounded-[var(--r-btn)]")
    expect(sor).toContain("border-tk-field")
    const tipus = screen.getAllByTestId("csomagpont-tipus")[0].className
    expect(tipus).toContain("text-label")
    expect(tipus).not.toMatch(/uppercase|tracking-/)
    const gomb = screen.getByTestId("csomagpont-kereses-gomb").className
    expect(gomb).toContain("border-tk-ink")
    expect(gomb).not.toContain("bg-black")
  })

  it("with the switch: the NAME comes first in the row, the type is a small label next to it, the address below", async () => {
    await rajzol(true)
    const sor = screen.getAllByTestId("csomagpont")[0]
    const szoveg = sor.textContent ?? ""
    expect(szoveg.indexOf("Teszt automata")).toBeGreaterThanOrEqual(0)
    expect(szoveg.indexOf("Teszt automata")).toBeLessThan(
      szoveg.indexOf("Csomagautomata"),
    )
    expect(szoveg.indexOf("Csomagautomata")).toBeLessThan(
      szoveg.indexOf("Teszt utca 1."),
    )
    const nev = screen.getByText("Teszt automata")
    expect(nev.className).toContain("font-semibold")
    // a jobb szelre kerulesnek a szuloje tolti ki a sort (`flex-1`), kulonben a cimke a nev mellett marad
    expect(nev.parentElement?.parentElement?.className).toContain("flex-1")
  })

  it("with the switch: the out-of-service point is not clickable, and its reason stays readable (no row-wide fade, ink, bold)", async () => {
    await rajzol(true)
    const sor = screen.getAllByTestId("csomagpont")[1] as HTMLButtonElement
    expect(sor.disabled).toBe(true)
    expect(sor.className).not.toContain("opacity-")
    expect(sor.className).toContain("cursor-not-allowed")
    const ok = screen.getByTestId("csomagpont-figyelmeztetes")
    expect(ok.textContent).toBe("Átmenetileg nem elérhető.")
    expect(ok.className).toContain("text-tk-ink")
    expect(ok.className).toContain("font-semibold")
  })

  it("with the switch: the chosen point is an ink-bordered card with a 'Kiválasztva' pill; without the switch the old sentence", () => {
    const { unmount } = render(
      <A2Provider ertek>
        <CsomagpontValaszto
          szolgaltato="GLS"
          kivalasztott={{ name: "Teszt automata", address: "Teszt utca 1." }}
          onValaszt={() => {}}
        />
      </A2Provider>,
    )
    const kartya = screen.getByTestId("csomagpont-kivalasztott")
    expect(kartya.className.split(" ")).toContain("border-2")
    expect(kartya.className.split(" ")).toContain("border-tk-ink")
    expect(screen.getByTestId("csomagpont-kivalasztva-cimke").textContent).toBe(
      "Kiválasztva",
    )
    expect(kartya.textContent).toContain("Teszt automata")
    expect(kartya.textContent).toContain("Teszt utca 1.")
    unmount()
    render(
      <A2Provider ertek={false}>
        <CsomagpontValaszto
          szolgaltato="GLS"
          kivalasztott={{ name: "Teszt automata", address: "Teszt utca 1." }}
          onValaszt={() => {}}
        />
      </A2Provider>,
    )
    expect(screen.queryByTestId("csomagpont-kivalasztva-cimke")).toBeNull()
    expect(screen.getByTestId("csomagpont-kivalasztott").textContent).toContain(
      "Kiválasztott átvételi pont: Teszt automata",
    )
  })
})
