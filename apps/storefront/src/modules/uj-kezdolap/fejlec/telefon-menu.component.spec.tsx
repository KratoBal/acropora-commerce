import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { TelefonMenu, type TelefonMenuPont } from "./telefon-menu"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

afterEach(() => {
  cleanup()
  document.body.style.overflow = ""
})

const PONTOK: TelefonMenuPont[] = [
  {
    felirat: "Élőállat",
    href: "/categories/halak",
    oszlopok: [
      {
        cim: "Halak",
        href: "/categories/halak",
        linkek: [{ nev: "Bohóchalak", href: "/categories/bohochalak" }],
      },
    ],
    osszes: { nev: "Összes élőállat", href: "/categories/elo" },
  },
  {
    felirat: "Szolgáltatások",
    href: "/szolgaltatasok",
    oszlopok: [],
    osszes: null,
  },
]

/**
 * A HAMBURGER-MENU TELEFONON (acrobot 72166/72200; Picasso: a kategoriak telefonon csak a gorgetheto soron at ertek el). MI PIROSIT: ha a panel alapbol nyitva lenne; ha a gomb nem jelezne
 * (`aria-expanded`); ha a nyitas nem a bezaro gombra vinne a fokuszt; ha az Escape nem zarna, vagy nem adna vissza a fokuszt; ha egy link nem zarna a panelt; ha a Tab kiszokhetne a
 * panelbol (a hatterbe); ha az oldal gorgetese nyitva nem lenne zarolva, vagy bezaras utan zarolva maradna; ha az almenus pont nem `details` lenne (billentyuzet nelkul nem nyilna);
 * ha a pont a cel-oldalara nem vinne (almenu nelkul).
 */
describe("TelefonMenu", () => {
  const gomb = () => screen.getByTestId("uj-telefon-menu-gomb")
  const panel = () => screen.getByTestId("uj-telefon-menu-panel")

  // the OS text of the link may end in an arrow; the menu draws its own
  it.each(["Összes kategória →", "Összes kategória", "Összes kategória  → "])(
    'the "all" link carries one arrow, whatever the text: %j',
    (nev) => {
      render(
        <TelefonMenu
          pontok={[{ ...PONTOK[0]!, osszes: { nev, href: "/categories/elo" } }]}
        />,
      )
      const link = screen
        .getByTestId("uj-telefon-menu-panel")
        .querySelector('a[href$="/categories/elo"]')!
      expect(link.textContent).toBe("Összes kategória →")
    },
  )

  it("closed at first: the button announces it, the panel is hidden", () => {
    render(<TelefonMenu pontok={PONTOK} />)
    expect(gomb().getAttribute("aria-expanded")).toBe("false")
    expect(panel().hasAttribute("hidden")).toBe(true)
    expect(gomb().getAttribute("aria-controls")).toBe(panel().id)
  })

  it("opening shows the panel, moves the focus to the close button and locks the page scroll", () => {
    render(<TelefonMenu pontok={PONTOK} />)
    fireEvent.click(gomb())
    expect(panel().hasAttribute("hidden")).toBe(false)
    expect(panel().getAttribute("role")).toBe("dialog")
    expect(panel().getAttribute("aria-modal")).toBe("true")
    expect(document.activeElement).toBe(
      screen.getByTestId("uj-telefon-menu-bezar"),
    )
    expect(document.body.style.overflow).toBe("hidden")
  })

  it("Escape closes it, gives the focus back to the button and releases the scroll", () => {
    render(<TelefonMenu pontok={PONTOK} />)
    fireEvent.click(gomb())
    fireEvent.keyDown(document, { key: "Escape" })
    expect(panel().hasAttribute("hidden")).toBe(true)
    expect(document.activeElement).toBe(gomb())
    expect(document.body.style.overflow).toBe("")
  })

  it("the close button and every link close it", () => {
    render(<TelefonMenu pontok={PONTOK} />)
    fireEvent.click(gomb())
    fireEvent.click(screen.getByTestId("uj-telefon-menu-bezar"))
    expect(panel().hasAttribute("hidden")).toBe(true)
    fireEvent.click(gomb())
    fireEvent.click(screen.getByText("Szolgáltatások"))
    expect(panel().hasAttribute("hidden")).toBe(true)
  })

  it("Tab stays inside the open panel (from the last element to the first and back)", () => {
    render(<TelefonMenu pontok={PONTOK} />)
    fireEvent.click(gomb())
    const elemek = Array.from(
      panel().querySelectorAll<HTMLElement>("a[href], button, summary"),
    )
    const elso = elemek[0]!
    const utolso = elemek[elemek.length - 1]!
    utolso.focus()
    fireEvent.keyDown(document, { key: "Tab" })
    expect(document.activeElement).toBe(elso)
    elso.focus()
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true })
    expect(document.activeElement).toBe(utolso)
  })

  it("an item with columns is a details accordion (columns' titles and links inside, the all-link last); one without is a plain link to its page", () => {
    render(<TelefonMenu pontok={PONTOK} />)
    const reszletek = panel().querySelectorAll("details")
    expect(reszletek).toHaveLength(1)
    const d = reszletek[0]!
    expect(d.querySelector("summary")!.textContent).toBe("Élőállat")
    const hrefek = Array.from(d.querySelectorAll("a")).map((a) =>
      a.getAttribute("href"),
    )
    expect(hrefek).toEqual([
      "/hu/categories/halak",
      "/hu/categories/bohochalak",
      "/hu/categories/elo",
    ])
    const egyszeru = screen.getByText("Szolgáltatások").closest("a")!
    expect(egyszeru.getAttribute("href")).toBe("/hu/szolgaltatasok")
    expect(egyszeru.closest("details")).toBeNull()
  })

  it("the full catalogue and the account are always there, only phones see the button", () => {
    render(<TelefonMenu pontok={[]} />)
    expect(
      screen.getByTestId("uj-telefon-termekeink").getAttribute("href"),
    ).toBe("/hu/store")
    expect(panel().querySelector('a[href="/hu/account"]')).not.toBeNull()
    expect(gomb().parentElement!.className).toContain("small:hidden")
  })
})
