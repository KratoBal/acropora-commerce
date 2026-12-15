import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { useState } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))
const kereses = vi.hoisted(() => ({ foxpost: vi.fn() }))
vi.mock("@lib/data/csomagpont", () => ({
  searchFoxpostPickupPoints: kereses.foxpost,
  searchGlsPickupPoints: vi.fn(),
}))

import { A2Provider } from "@modules/common/a2-context"

import FoxpostValaszto from "../foxpost-valaszto"
import GlsValaszto from "../gls-valaszto"
import KivalasztottPontKartya from "./kivalasztott-pont-kartya"

afterEach(cleanup)

const foxpost = (a2: boolean) =>
  render(
    <A2Provider ertek={a2}>
      <FoxpostValaszto
        kivalasztott={{
          name: "Teszt A-Box",
          address: "1051 Budapest, Teszt utca 1.",
          variant: "FOXPOST A-BOX",
        }}
        onValaszt={() => {}}
      />
    </A2Provider>,
  )

const gls = (a2: boolean) =>
  render(
    <A2Provider ertek={a2}>
      <GlsValaszto
        optionId="so-gls"
        nehez={false}
        kivalasztott={{
          name: "GLS Automata – Allee",
          address: "1117 Budapest, Október huszonharmadika utca 8–10.",
          type: "parcel-locker",
        }}
        onValaszt={() => {}}
      />
    </A2Provider>,
  )

/**
 * A KIVALASZTOTT ATVETELI PONT A FOXPOST- ES A GLS-VALASZTOBAN AZ A v2 KAPCSOLO MOGOTT (Picasso 73083/73111: a kivalasztott allapot lathato, a tipus a tablettaval egy sorban; barracuda 73110: fokusz a kartyara).
 * MI PIROSIT: ha a kapcsolo nelkuli kartya valtozna (nagybetus sargarez "KIVALASZTOTT PONT"); ha az A v2 kartya nem 2 px tinta keretes, nincs "Kiválasztva" tabletta; ha a Foxpost tipusa nem a tablettaval
 * egy sorban all; ha a "Masik pont" nem marad meg (a regi azonositoval); ha a kartya fokuszt kap oldalbetolteskor (nem kaphat), vagy NEM kap, ha a vevo most valasztott.
 */
describe("a kiválasztott pont kártyája", () => {
  it("Foxpost without the switch: the old card (the uppercase label, no pill)", () => {
    foxpost(false)
    const kartya = screen.getByTestId("foxpost-kivalasztott")
    expect(kartya.className).toContain("border-acr-line")
    expect(screen.queryByTestId("pont-kivalasztva-cimke")).toBeNull()
  })

  it("Foxpost with the switch: ink-bordered card, the pill carries the type, the name and address below, 'other point' kept", () => {
    foxpost(true)
    const kartya = screen.getByTestId("foxpost-kivalasztott")
    expect(kartya.className.split(" ")).toContain("border-2")
    expect(kartya.className.split(" ")).toContain("border-tk-ink")
    expect(screen.getByTestId("pont-kivalasztva-cimke").textContent).toMatch(
      /^Kiválasztva · .+/,
    )
    expect(kartya.textContent).toContain("Teszt A-Box")
    expect(kartya.textContent).toContain("1051 Budapest, Teszt utca 1.")
    expect(screen.getByTestId("foxpost-masik-pont")).toBeInTheDocument()
    // oldalbetolteskor nem lop fokuszt
    expect(document.activeElement).not.toBe(kartya)
  })

  it("GLS with the switch: the same card (the pill, the type logo), the old one without it", () => {
    gls(false)
    expect(screen.getByTestId("gls-kivalasztott").className).toContain(
      "border-acr-line",
    )
    cleanup()
    gls(true)
    const kartya = screen.getByTestId("gls-kivalasztott")
    expect(kartya.className.split(" ")).toContain("border-tk-ink")
    expect(screen.getByTestId("pont-kivalasztva-cimke").textContent).toBe(
      "Kiválasztva",
    )
    expect(screen.getByTestId("gls-kivalasztott-logo")).toBeInTheDocument()
    expect(kartya.textContent).toContain("GLS Automata – Allee")
    expect(screen.getByTestId("gls-masik-pont")).toBeInTheDocument()
    // a tipus (a logo) es a nyitvatartas (a cim sora) MAR ki van irva: az info-sor nem ismetli (Picasso 73158)
    expect(kartya.textContent?.match(/GLS Automata/g)?.length).toBe(1)
    expect(kartya.getAttribute("role")).toBe("group")
    expect(kartya.getAttribute("aria-label")).toBe(
      "Kiválasztva: GLS Automata – Allee",
    )
  })

  it("the card takes focus when the customer has just chosen (fokuszra), and not otherwise; 'other point' calls back", () => {
    const masik = vi.fn()
    const { rerender } = render(
      <KivalasztottPontKartya
        kivalasztvaFelirat="Kiválasztva"
        nev="Pont"
        masikFelirat="Másik pont"
        onMasik={masik}
        testId="kartya"
        masikTestId="masik"
      />,
    )
    expect(document.activeElement).not.toBe(screen.getByTestId("kartya"))
    rerender(
      <KivalasztottPontKartya
        kivalasztvaFelirat="Kiválasztva"
        nev="Pont"
        masikFelirat="Másik pont"
        onMasik={masik}
        fokuszra
        testId="kartya"
        masikTestId="masik"
      />,
    )
    expect(document.activeElement).toBe(screen.getByTestId("kartya"))
    fireEvent.click(screen.getByTestId("masik"))
    expect(masik).toHaveBeenCalledTimes(1)
  })

  it("Foxpost: after the customer picks a point from the list, the card appears AND takes focus (the list is gone)", async () => {
    kereses.foxpost.mockResolvedValue({
      elerheto: true,
      pontok: [
        {
          id: "p1",
          name: "Teszt A-Box",
          address: "1051 Budapest, Teszt utca 1.",
          zip: "1051",
          city: "Budapest",
          variant: "FOXPOST A-BOX",
        },
      ],
      talalat: 1,
    })
    function Teszt() {
      const [k, setK] = useState<{ name: string; address: string } | null>(null)
      return (
        <A2Provider ertek>
          <FoxpostValaszto
            kivalasztott={k}
            onValaszt={(pont) => {
              setK({ name: pont.name, address: pont.address })
            }}
          />
        </A2Provider>
      )
    }
    render(<Teszt />)
    const listaGomb = await screen.findByTestId("foxpost-kereso-lista")
    fireEvent.click(listaGomb)
    fireEvent.change(screen.getByTestId("csomagpont-kereses"), {
      target: { value: "1051" },
    })
    fireEvent.click(screen.getByTestId("csomagpont-kereses-gomb"))
    await waitFor(() => screen.getByTestId("csomagpont"))
    fireEvent.click(screen.getByTestId("csomagpont"))
    const kartya = await screen.findByTestId("foxpost-kivalasztott")
    await waitFor(() => expect(document.activeElement).toBe(kartya))
  })
})
