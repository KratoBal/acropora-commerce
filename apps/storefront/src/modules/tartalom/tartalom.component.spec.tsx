import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { TartalomListaElem, TartalomOldal } from "@lib/data/tartalom"

import { TartalomLista } from "./tartalom-lista"
import { TartalomOldalSablon } from "./tartalom-oldal"

vi.mock("next/navigation", () => ({ useParams: () => ({ countryCode: "hu" }) }))

afterEach(cleanup)

const elem = (felulir: Partial<TartalomListaElem> = {}): TartalomListaElem => ({
  kind: "ARTICLE",
  handle: "vizcsere",
  title: "Vízcsere, hogyan csináljam?",
  summary: "Röviden a vízcseréről.",
  cover_image_url: null,
  cover_image_alt: null,
  published_at: "2024-05-31T22:30:00.000Z",
  updated_at: null,
  ...felulir,
})

const oldal = (felulir: Partial<TartalomOldal> = {}): TartalomOldal => ({
  ...elem(),
  seo_title: null,
  meta_description: null,
  body_html: "<p>Szöveg</p>",
  ...felulir,
})

/**
 * A TUDASTAR LISTAJA ES A CIKK SABLONJA (d99794b8). MI PIROSIT: ha a lista ures adatra torott oldalt ad a szotarbol irt sor helyett; ha
 * a cikk kartyaja nem a `/hu/tudastar/<handle>` cimre mutat; ha a cikk torzse tisztitas nelkul kerul az oldalra; ha az allando oldalon
 * (`PAGE`) megjelenik a "vissza a Tudastarba" link vagy a datum; ha a cikk cimsora nem `h1`.
 */
describe("a Tudástár listája", () => {
  it("üres listára a szótárból írt sor áll, nem törött oldal", () => {
    render(<TartalomLista cikkek={[]} />)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Tudástár",
    )
    expect(screen.getByTestId("tudastar-ures").textContent).toBe(
      "A Tudástárban még nincs cikk.",
    )
    expect(screen.queryAllByTestId("tudastar-cikk")).toHaveLength(0)
  })

  it("a cikk kártyája a saját címére mutat, dátummal és bevezetővel", () => {
    render(<TartalomLista cikkek={[elem()]} />)
    const kartya = screen.getByTestId("tudastar-cikk")
    expect(kartya.querySelector("a")?.getAttribute("href")).toBe(
      "/hu/tudastar/vizcsere",
    )
    expect(kartya.textContent).toContain("Vízcsere, hogyan csináljam?")
    expect(kartya.textContent).toContain("2024. június 1.")
    expect(kartya.textContent).toContain("Röviden a vízcseréről.")
  })

  it("angolul a lap címe angol", () => {
    render(<TartalomLista cikkek={[]} locale="en" />)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Knowledge base",
    )
  })
})

describe("a cikk és az állandó oldal sablonja", () => {
  it("a cikknek h1 címe, dátuma, vissza-linkje és tisztított törzse van", () => {
    render(
      <TartalomOldalSablon
        oldal={oldal({ body_html: "<p>Szöveg</p><script>alert(1)</script>" })}
      />,
    )
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Vízcsere, hogyan csináljam?",
    )
    expect(screen.getByTestId("tartalom-datum").textContent).toBe(
      "2024. június 1.",
    )
    expect(screen.getByTestId("tartalom-vissza").getAttribute("href")).toBe(
      "/hu/tudastar",
    )
    const torzs = screen.getByTestId("tartalom-torzs")
    expect(torzs.textContent).toContain("Szöveg")
    expect(torzs.innerHTML).not.toMatch(/<script/i)
    expect(torzs.className).toContain("leiras-tartalom")
  })

  it("az állandó oldalon nincs vissza-link és dátum", () => {
    render(
      <TartalomOldalSablon oldal={oldal({ kind: "PAGE", handle: "rolunk" })} />,
    )
    expect(screen.queryByTestId("tartalom-vissza")).toBeNull()
    expect(screen.queryByTestId("tartalom-datum")).toBeNull()
  })

  it("a borítókép alt szövege az adatból jön, hiány esetén díszítő (üres)", () => {
    const { rerender } = render(
      <TartalomOldalSablon
        oldal={oldal({
          cover_image_url: "https://commerce-stage.acropora.hu/static/a.webp",
          cover_image_alt: "Egy akvárium vízcsere közben",
        })}
      />,
    )
    expect(screen.getByTestId("tartalom-boritokep").getAttribute("alt")).toBe(
      "Egy akvárium vízcsere közben",
    )
    rerender(
      <TartalomOldalSablon
        oldal={oldal({
          cover_image_url: "https://commerce-stage.acropora.hu/static/a.webp",
        })}
      />,
    )
    expect(screen.getByTestId("tartalom-boritokep").getAttribute("alt")).toBe(
      "",
    )
  })

  it("a szóköz nélküli hashtag-sor és URL a dobozon belül törik (cím, törzs, kártya)", () => {
    // jsdom does not lay out, so the rule is held on the class that carries `overflow-wrap`; the 390 px screenshot is the layout proof
    render(<TartalomOldalSablon oldal={oldal()} />)
    expect(screen.getByRole("heading", { level: 1 }).className).toContain(
      "break-words",
    )
    expect(screen.getByTestId("tartalom-torzs").className).toContain(
      "break-words",
    )
    cleanup()
    render(<TartalomLista cikkek={[elem()]} />)
    expect(
      screen.getByTestId("tudastar-cikk").querySelector("a > span")?.className,
    ).toContain("break-words")
  })

  it("a lista borítója nem zsugorodik a szöveg mellett: minden kártyán ugyanaz a 240 px", () => {
    // measured on the test storefront at 1440 (2026-12-05): without shrink-0 the flex row squeezed the covers to 125..240 px wide
    render(
      <TartalomLista
        cikkek={[
          elem({
            cover_image_url: "https://commerce-stage.acropora.hu/static/a.webp",
          }),
        ]}
      />,
    )
    expect(screen.getByTestId("tudastar-cikk-kep").className).toContain(
      "shrink-0",
    )
  })
})
