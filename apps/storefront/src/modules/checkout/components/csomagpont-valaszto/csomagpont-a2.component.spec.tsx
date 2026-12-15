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

const rajzol = async (a2: boolean) => {
  render(
    <A2Provider ertek={a2}>
      <CsomagpontValaszto
        szolgaltato="GLS"
        kereso={async () => ({ elerheto: true, pontok: [PONT], talalat: 1 })}
        onValaszt={() => {}}
      />
    </A2Provider>,
  )
  fireEvent.change(screen.getByTestId("csomagpont-kereses"), {
    target: { value: "1051" },
  })
  fireEvent.click(screen.getByTestId("csomagpont-kereses-gomb"))
  await waitFor(() => screen.getByTestId("csomagpont"))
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
    expect(screen.getByTestId("csomagpont-tipus").className).toContain(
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
    const sor = screen.getByTestId("csomagpont").className.split(" ")
    expect(sor).toContain("rounded-[var(--r-btn)]")
    expect(sor).toContain("border-tk-field")
    const tipus = screen.getByTestId("csomagpont-tipus").className
    expect(tipus).toContain("text-label")
    expect(tipus).not.toMatch(/uppercase|tracking-/)
    const gomb = screen.getByTestId("csomagpont-kereses-gomb").className
    expect(gomb).toContain("border-tk-ink")
    expect(gomb).not.toContain("bg-black")
  })
})
