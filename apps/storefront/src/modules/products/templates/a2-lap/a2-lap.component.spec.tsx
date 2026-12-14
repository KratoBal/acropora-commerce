import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import A2Lap, { A2_NARANCS } from "./index"

afterEach(cleanup)

const mind = {
  morzsa: <span>morzsa</span>,
  tartalom: {
    foto: <div data-testid="x-foto">foto</div>,
    cimsor: <h1>Cím</h1>,
    ar: <div data-testid="x-ar">ár</div>,
    valaszto: <div data-testid="x-valaszto">választó</div>,
    mennyiseg: <div data-testid="x-mennyiseg">mennyiség</div>,
    elerhetoseg: <div data-testid="x-elerhetoseg">elérhetőség</div>,
    kerdezd: <div data-testid="x-kerdezd">kérdezd</div>,
    fulek: <div data-testid="x-fulek">leírás</div>,
    kiegeszitok: <div data-testid="x-kiegeszitok">kiegészítők</div>,
    hasonlo: <div data-testid="x-hasonlo">hasonlók</div>,
    "ragados-sav": <div data-testid="x-sav">sáv</div>,
  },
}

/**
 * AZ A V2 TERMEKLAP ELRENDEZESE (3. kor). MI PIROSIT: ha a fotó és a vásárlási oszlop nem EGY fehér kártyán belül, egymás mellett állna; ha a vásárlási oszlop sorrendje megváltozna (cím, ár, választó, mennyiség,
 * elérhetőség, kérdezd); ha a leírás, a kiegészítők, a hasonlók vagy a sáv hiányozna vagy kívülre esne; ha üres szakaszból üres doboz vagy cím maradna; ha a narancs gomb-token nem ezen az al-fán állna.
 */
describe("A2Lap", () => {
  it("one white card holds the photo and the buying column, in the frame's own order", () => {
    render(<A2Lap {...mind} />)
    const kartya = screen.getByTestId("a2-felso")
    expect(kartya.className).toContain("bg-tk-surface")
    expect(kartya.className).toContain("lg:grid-cols-2")
    expect(kartya.contains(screen.getByTestId("x-foto"))).toBe(true)
    const oszlop = screen.getByTestId("a2-info")
    expect(kartya.contains(oszlop)).toBe(true)
    const sorrend = Array.from(oszlop.children).map((e) => e.textContent)
    expect(sorrend).toEqual([
      "Cím",
      "ár",
      "választó",
      "mennyiség",
      "elérhetőség",
      "Kérdezd minketkérdezd",
    ])
  })

  it("the description card, the two rows with their titles and the bar follow the top card", () => {
    render(<A2Lap {...mind} />)
    const lap = screen.getByTestId("a2-lap")
    const sorrend = [
      "a2-felso",
      "a2-leiras",
      "a2-szakasz-kiegeszitok",
      "a2-szakasz-hasonlo",
      "a2-ragados-sav",
    ].map((id) => Array.from(lap.children).indexOf(screen.getByTestId(id)))
    expect(sorrend.every((i) => i >= 0)).toBe(true)
    expect([...sorrend].sort((a, b) => a - b)).toEqual(sorrend)
    expect(screen.getByTestId("a2-szakasz-kiegeszitok").textContent).toContain(
      "Ami még kellhet hozzá",
    )
    expect(screen.getByTestId("a2-szakasz-hasonlo").textContent).toContain(
      "Hasonló termékek",
    )
  })

  it("the shipping lines sit between the availability box and the ask-us box", () => {
    render(<A2Lap {...mind} szallitas={<div>szállítás</div>} />)
    const sorrend = Array.from(screen.getByTestId("a2-info").children).map(
      (e) => e.textContent,
    )
    expect(sorrend.indexOf("szállítás")).toBe(
      sorrend.indexOf("elérhetőség") + 1,
    )
    expect(sorrend.indexOf("szállítás")).toBeLessThan(
      sorrend.indexOf("Kérdezd minketkérdezd"),
    )
  })

  it("the description card overrides a stored table's inline width and height (a livestock sheet comes as a 366px table)", () => {
    render(<A2Lap {...mind} />)
    const osztaly = screen.getByTestId("a2-leiras").className
    for (const kell of [
      "[&_table]:!w-full",
      "[&_table]:!h-auto",
      "[&_tr]:!h-auto",
      "[&_td]:!h-auto",
      "[&_td:first-child]:!w-[24%]",
    ])
      expect(osztaly).toContain(kell)
  })

  it("an empty slot leaves no card, no title and no bar wrapper", () => {
    render(
      <A2Lap
        tartalom={{
          foto: <div>foto</div>,
          cimsor: <h1>Cím</h1>,
          kiegeszitok: [],
          hasonlo: undefined,
        }}
      />,
    )
    expect(screen.queryByTestId("a2-leiras")).toBeNull()
    expect(screen.queryByTestId("a2-szakasz-kiegeszitok")).toBeNull()
    expect(screen.queryByTestId("a2-szakasz-hasonlo")).toBeNull()
    expect(screen.queryByTestId("a2-ragados-sav")).toBeNull()
    expect(screen.queryByTestId("a2-morzsa")).toBeNull()
  })

  it("the A orange is the button token of this subtree, and no world switch is set (light is the default)", () => {
    render(<A2Lap {...mind} />)
    const lap = screen.getByTestId("a2-lap")
    expect(lap.hasAttribute("data-vilag")).toBe(false)
    expect(lap.style.getPropertyValue("--terv-kiemel")).toBe(A2_NARANCS)
  })

  it("the bottom bar is fixed, phone only (no bar on the desktop), and hidden until the main buy button leaves the view", () => {
    render(<A2Lap {...mind} />)
    const sav = screen.getByTestId("a2-ragados-sav")
    expect(sav.className).toContain("fixed")
    expect(sav.className).toContain("bottom-0")
    expect(sav.className).toContain("lg:hidden")
    // no main buy button in this fixture and no observer: the bar stays visible (the old behaviour: the buyer is never left without the action)
    expect(sav.getAttribute("data-latszik")).toBe("igen")
  })
})

/**
 * A WYSIWYG SZALAG A FOTON (elo allat, A v2; acrobot 71833). MI PIROSIT: ha a szalag a kapott szoveggel nem jelenne meg a fotodoboz felett; ha szalag nelkul is allna egy ures szalag; ha a szalag a fotoban megakadalyozna a kattintast (pointer-events).
 */
describe("A2Lap szalag", () => {
  it("draws the ribbon over the photo when given one, nothing without", () => {
    render(<A2Lap {...mind} szalag="Ezt a példányt kapod" />)
    const szalag = screen.getByTestId("a2-wysiwyg-szalag")
    expect(szalag.textContent).toBe("Ezt a példányt kapod")
    expect(szalag.className).toContain("pointer-events-none")
    expect(
      screen.getByTestId("a2-foto").contains(screen.getByTestId("x-foto")),
    ).toBe(true)
    expect(screen.getByTestId("a2-foto").contains(szalag)).toBe(true)
    cleanup()
    render(<A2Lap {...mind} />)
    expect(screen.queryByTestId("a2-wysiwyg-szalag")).toBeNull()
  })

  it("the ribbon stands at the top RIGHT, so it never covers the frame's own badge at the photo's top left", () => {
    render(<A2Lap {...mind} szalag="Ezt a példányt kapod" />)
    const osztaly = screen.getByTestId("a2-wysiwyg-szalag").className
    expect(osztaly).toContain("right-3")
    expect(osztaly).not.toContain("left-3")
  })
})
