import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { CEG } from "@lib/ceg"
import {
  ablakNyitva,
  nezettTermek,
  termekcsikHelye,
} from "@lib/sutyerak/allapot"
import type { SutyerakKartya } from "@lib/sutyerak/szerzodes"

const utvonal = vi.hoisted(() => ({ most: "/hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => utvonal.most,
  useRouter: () => ({ prefetch: vi.fn(), push: vi.fn() }),
}))

import { alsoSavMagassag, kosarSorLent, vezerloASarokban } from "./also-hely"
import { alaphelyzet } from "./beszelgetes"
import { SutyerakLablecHivatkozas } from "./lablec-hivatkozas"
import { NezettTermekJelzo } from "./nezett-termek-jelzo"
import { SutyerakSziget } from "./sziget"

/*
  THE CHAT'S WINDOW, STATES 1-6 OF THE DESIGN (card 99a83bee). WHAT TURNS THESE RED: the figure appears while the route says
  off; an answer's text is read as HTML; the open product gets a second card; a limit leaves the input on screen; the footer
  link shows where the chat is off.
*/

let beallitas: unknown
let valaszok: unknown[]
const post = vi.fn()

beforeEach(() => {
  beallitas = { be: true, belepve: false }
  valaszok = []
  post.mockReset()
  window.sessionStorage.clear()
  alaphelyzet()
  nezettTermek.legyen(null)
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(beallitas)
      post(JSON.parse(String(init.body)))
      const v = valaszok.shift()
      if (v === undefined) return new Promise<Response>(() => {})
      return Response.json(v)
    }),
  )
})

afterEach(() => {
  utvonal.most = "/hu"
  cleanup()
  alaphelyzet()
  vi.unstubAllGlobals()
})

const ures = () => act(async () => new Promise((r) => setImmediate(r)))

const kirajzol = async (tartalom?: React.ReactNode) => {
  const eredmeny = render(
    <>
      <SutyerakSziget />
      <SutyerakLablecHivatkozas />
      {tartalom}
    </>,
  )
  await ures()
  return eredmeny
}

const figuraGomb = () =>
  screen.getByTestId("sutyerak-figura").querySelector(".sk-nyit")!

const kinyit = async () => {
  fireEvent.click(figuraGomb())
  await ures()
}

const kerdez = async (szoveg: string) => {
  fireEvent.change(screen.getByLabelText("Kérdés Sutyeráknak"), {
    target: { value: szoveg },
  })
  fireEvent.click(screen.getByRole("button", { name: "Küldés" }))
  await ures()
}

const kartya = (resz: Partial<SutyerakKartya> = {}) =>
  ({
    handle: "amin",
    nev: "Fauna Marin AMIN",
    kep: null,
    ar: { most: 29990, eredeti: null, szazalek: null },
    rendelheto: true,
    ...resz,
  }) as SutyerakKartya

const valasz = (resz: Record<string, unknown> = {}) => ({
  allapot: "valasz",
  szoveg: "A gyártó adagja: **0,5 ml**.\n\nNézd meg a címkét.",
  kartyak: [],
  kollega: false,
  hatralevo: 1,
  ...resz,
})

describe("closed", () => {
  it("draws nothing, and no footer link, while the route says off", async () => {
    beallitas = { be: false, belepve: false }
    await kirajzol()
    expect(screen.queryByTestId("sutyerak-figura")).toBeNull()
    expect(screen.queryByTestId("footer-sutyerak")).toBeNull()
  })

  it("the X hides the figure; the footer link brings it back, open", async () => {
    await kirajzol()
    fireEvent.click(screen.getByRole("button", { name: "Sutyerák elrejtése" }))
    expect(screen.queryByTestId("sutyerak-figura")).toBeNull()
    fireEvent.click(screen.getByTestId("footer-sutyerak"))
    await ures()
    expect(screen.getByRole("dialog", { name: "Sutyerák" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Bezárás" }))
    await ures()
    expect(screen.getByTestId("sutyerak-figura")).toBeInTheDocument()
  })

  it("steps aside while a marked control is under it, and comes back when the control has moved on", async () => {
    let nyilTeteje = 705
    const mert = vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: Element) {
        const [x, y, w, h] = this.matches(".sk-sarok")
          ? [298, 724, 84, 96]
          : this.matches("[data-sarok-szabad] button")
            ? [314, nyilTeteje, 44, 44]
            : [0, 0, 0, 0]
        return {
          left: x,
          right: x + w,
          top: y,
          bottom: y + h,
          width: w,
          height: h,
        } as DOMRect
      })
    const gorget = () =>
      act(async () => {
        window.dispatchEvent(new Event("scroll"))
        await new Promise((r) => window.requestAnimationFrame(r))
      })
    await kirajzol(
      <div data-sarok-szabad>
        <button type="button">›</button>
      </div>,
    )
    await gorget()
    const figura = screen.getByTestId("sutyerak-figura")
    expect(figura).toHaveAttribute("data-felreall", "igen")
    nyilTeteje = 400
    await gorget()
    expect(figura).not.toHaveAttribute("data-felreall")
    mert.mockRestore()
  })

  // Picasso 2026-12-28, row 2: on a phone's form page the big figure covered the link and the save button
  it.each([
    ["phone, account page", true, "/hu/account/profile", true],
    ["phone, gift card page", true, "/hu/ajandekkartya", true],
    ["phone, forgotten password", true, "/en-hu/elfelejtett-jelszo", true],
    ["phone, shop page", true, "/hu/store", false],
    ["desktop, account page", false, "/hu/account", false],
  ])("%s", async (_nev, telefon, ut, kicsi) => {
    utvonal.most = ut
    vi.stubGlobal("matchMedia", () => ({
      matches: telefon,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    await kirajzol()
    const figura = screen.getByTestId("sutyerak-figura")
    expect(figura.classList.contains("sk-kicsi")).toBe(kicsi)
    expect(figura.querySelector(".sk-nyit > b") === null).toBe(kicsi)
    // a button with a word on it is named with that word; the small one keeps the full sentence
    expect(figura.querySelector(".sk-nyit")!.getAttribute("aria-label")).toBe(
      kicsi ? "Kérdezd Sutyerákot" : "Kérdezz! Sutyerák",
    )
    expect(
      screen.queryByRole("button", { name: "Sutyerák elrejtése" }) === null,
    ).toBe(kicsi)
  })

  it("Escape closes and the focus returns to the figure", async () => {
    await kirajzol()
    await kinyit()
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })
    await ures()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(document.activeElement).toBe(figuraGomb())
  })
})

describe("the footer link", () => {
  it("shows only where the chat itself is on the page: not on the checkout, reached from a shop page", async () => {
    const lap = (szigettel: boolean) => (
      <>
        {szigettel ? <SutyerakSziget /> : null}
        <SutyerakLablecHivatkozas />
      </>
    )
    const { rerender } = render(lap(true))
    await ures()
    expect(screen.getByTestId("footer-sutyerak")).toBeInTheDocument()
    rerender(lap(false))
    expect(screen.queryByTestId("footer-sutyerak")).toBeNull()
    rerender(lap(true))
    await ures()
    expect(screen.getByTestId("footer-sutyerak")).toBeInTheDocument()
  })
})

describe("open", () => {
  it("offers the general questions; on a product page the product's, sent with its handle", async () => {
    await kirajzol()
    await kinyit()
    expect(screen.getByText("Mit szeretnél tudni?")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Mennyibe kerül…" }))
    expect(screen.getByLabelText("Kérdés Sutyeráknak")).toHaveValue(
      "Mennyibe kerül ",
    )
    expect(post).not.toHaveBeenCalled()

    act(() => nezettTermek.legyen({ nev: "AMIN 1000ml", handle: "amin" }))
    fireEvent.click(screen.getByRole("button", { name: "Mire jó?" }))
    await ures()
    expect(post).toHaveBeenCalledWith({
      kerdes: "Mire jó?",
      termek: "amin",
      elozmeny: [],
    })
  })

  it("keeps the strip's empty place under the notice", async () => {
    await kirajzol()
    await kinyit()
    const hely = termekcsikHelye.most()!
    expect(hely).toBeEmptyDOMElement()
    expect(hely.previousElementSibling).toHaveTextContent(
      "A kérdésedet egy külső AI-szolgáltató dolgozza fel, a webshopunk nem tárolja a beszélgetést.",
    )
    expect(screen.getByRole("link", { name: "Adatkezelés" })).toHaveAttribute(
      "href",
      "/hu/jogi/adatkezeles",
    )
  })

  it("does not promise anything about a signed-in visitor's conversation", async () => {
    beallitas = { be: true, belepve: true }
    await kirajzol()
    await kinyit()
    expect(
      screen.getByRole("link", { name: "Adatkezelés" }).parentElement,
    ).toHaveTextContent(
      /^AI válaszol, ezért tévedhet\. A kérdésedet egy külső AI-szolgáltató dolgozza fel\. Adatkezelés$/,
    )
  })

  it("waits with a Stop button that gives the question back", async () => {
    await kirajzol()
    await kinyit()
    await kerdez("Mennyit?")
    expect(screen.getByTestId("sutyerak-varakozas")).toHaveTextContent(
      "Utánanézek…",
    )
    expect(screen.queryByRole("button", { name: "Küldés" })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Leállítás" }))
    expect(screen.queryByTestId("sutyerak-varakozas")).toBeNull()
    expect(screen.getByLabelText("Kérdés Sutyeráknak")).toHaveValue("Mennyit?")
  })

  it("shows the answer's bold and paragraphs as text, never as HTML", async () => {
    valaszok = [valasz({ szoveg: "**erős** <img src=x onerror=alert(1)>" })]
    await kirajzol()
    await kinyit()
    await kerdez("x")
    const log = screen.getByRole("log")
    expect(log.querySelector("b")).toHaveTextContent("erős")
    expect(log.querySelector('img[src="x"]')).toBeNull()
    expect(log).toHaveTextContent("<img src=x onerror=alert(1)>")
  })

  it("draws the cards with the shop's price and a link; the open product gets none", async () => {
    valaszok = [
      valasz({
        kartyak: [
          kartya({ ar: { most: 29990, eredeti: 34990, szazalek: 14 } }),
          kartya({
            handle: "so",
            nev: "Reef Salt",
            ar: null,
            rendelheto: false,
          }),
        ],
      }),
    ]
    await kirajzol()
    await kinyit()
    await kerdez("x")
    const kartyak = screen.getAllByTestId("sutyerak-kartya")
    expect(kartyak).toHaveLength(2)
    expect(kartyak[0]).toHaveTextContent(/34\s990\sFt/)
    expect(kartyak[0]).toHaveTextContent(/29\s990\sFt/)
    expect(kartyak[0]).toHaveTextContent("Rendelhető")
    expect(kartyak[0]).toHaveTextContent(
      /Korábbi legalacsonyabb ár:\s34\s990\sFt/,
    )
    expect(kartyak[0]).toHaveTextContent("-14%")
    expect(kartyak[1]).not.toHaveTextContent(/Ft|Rendelhető/)
    expect(kartyak[0].querySelector("a")).toHaveAttribute(
      "href",
      "/hu/termek/amin",
    )
    act(() => nezettTermek.legyen({ nev: "AMIN", handle: "amin" }))
    expect(screen.getAllByTestId("sutyerak-kartya")).toHaveLength(1)
  })

  it("a broken card is left out, it does not break the window", async () => {
    valaszok = [
      valasz({
        kartyak: [
          null,
          {},
          { handle: "x", nev: "no price field" },
          kartya({ handle: "jo", kep: "not an address" }),
        ],
      }),
    ]
    await kirajzol()
    await kinyit()
    await kerdez("x")
    const kartyak = screen.getAllByTestId("sutyerak-kartya")
    expect(kartyak).toHaveLength(1)
    expect(kartyak[0].querySelector("img")).toBeNull()
  })

  it("an unsure answer brings the colleagues' box with the shop's own contacts", async () => {
    valaszok = [valasz({ kollega: true })]
    await kirajzol()
    await kinyit()
    await kerdez("x")
    const doboz = screen.getByTestId("sutyerak-kollega")
    expect(doboz).toHaveTextContent("Kedd-Péntek 10-18, Szombat 10-14")
    expect(doboz.querySelector('a[href^="mailto:"]')).toHaveTextContent(
      CEG.email,
    )
    expect(doboz.querySelector('a[href="tel:+36202676801"]')).not.toBeNull()
  })

  it("unavailable: a sentence, the colleagues and a retry of the same question", async () => {
    valaszok = [{ allapot: "nem_elerheto" }, valasz()]
    await kirajzol()
    await kinyit()
    await kerdez("x")
    expect(screen.getByTestId("sutyerak-hiba")).toHaveTextContent(
      "Most nem tudok válaszolni.",
    )
    expect(screen.getByTestId("sutyerak-kollega")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Próbáld újra" }))
    await ures()
    expect(post).toHaveBeenCalledTimes(2)
    expect(post.mock.calls[1]).toEqual(post.mock.calls[0])
    expect(screen.queryByTestId("sutyerak-hiba")).toBeNull()
  })

  it.each([
    ["vendeg", "Vendégként most ennyit tudtam segíteni", true],
    ["mindenki", "Mára sok kérdést kaptam", true],
    ["vevo", "Mára ennyit tudtam segíteni", false],
    ["vevok", "Mára sok kérdést kaptam, most nem tudok válaszolni", false],
  ])(
    "at the limit (%s) the field is gone and the box stands there",
    async (ki, cim, regisztracio) => {
      valaszok = [{ allapot: "korlat", ki }]
      await kirajzol()
      await kinyit()
      await kerdez("Mennyit?")
      expect(screen.getByTestId("sutyerak-korlat")).toHaveTextContent(cim)
      expect(screen.queryByLabelText("Kérdés Sutyeráknak")).toBeNull()
      expect(screen.getByRole("log")).toHaveTextContent("Mennyit?")
      expect(
        screen.queryByRole("link", { name: "Regisztrálok" }) !== null,
      ).toBe(regisztracio)
    },
  )

  it.each(["vevo", "vevok"])(
    "a signed-in customer's limit (%s) still stands at the next opening",
    async (ki) => {
      beallitas = { be: true, belepve: true }
      valaszok = [{ allapot: "korlat", ki }]
      await kirajzol()
      await kinyit()
      await kerdez("Mennyit?")
      fireEvent.click(screen.getByRole("button", { name: "Bezárás" }))
      await ures()
      await kinyit()
      expect(screen.getByTestId("sutyerak-korlat")).toBeInTheDocument()
    },
  )

  it.each(["vendeg", "mindenki"])(
    "signed in by another way, the limit (%s) is gone at the next opening; the question waits in the field",
    async (ki) => {
      valaszok = [{ allapot: "korlat", ki }]
      await kirajzol()
      await kinyit()
      await kerdez("Mennyit?")
      fireEvent.click(screen.getByRole("button", { name: "Bezárás" }))
      await ures()
      beallitas = { be: true, belepve: true }
      await kinyit()
      expect(screen.queryByTestId("sutyerak-korlat")).toBeNull()
      expect(screen.getByLabelText("Kérdés Sutyeráknak")).toHaveValue(
        "Mennyit?",
      )
    },
  )

  it("leaving to register closes the window and keeps the question for the return", async () => {
    valaszok = [{ allapot: "korlat", ki: "vendeg" }]
    await kirajzol()
    await kinyit()
    await kerdez("Mennyit?")
    const link = screen.getByRole("link", { name: "Regisztrálok" })
    expect(link).toHaveAttribute("href", "/hu/account?nezet=regisztracio")
    fireEvent.click(link)
    await ures()
    expect(ablakNyitva.most()).toBe(false)
    await kinyit()
    expect(screen.queryByTestId("sutyerak-korlat")).toBeNull()
    expect(screen.getByLabelText("Kérdés Sutyeráknak")).toHaveValue("Mennyit?")
  })

  it("asks the route again at an opening: switched off in between, the chat goes", async () => {
    await kirajzol()
    beallitas = { be: false, belepve: false }
    await kinyit()
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByTestId("sutyerak-figura")).toBeNull()
  })
})

describe("the product page tells which product is open", () => {
  it("and takes it back when it is left", () => {
    const { unmount } = render(<NezettTermekJelzo nev="AMIN" handle="amin" />)
    expect(nezettTermek.most()).toEqual({ nev: "AMIN", handle: "amin" })
    unmount()
    expect(nezettTermek.most()).toBeNull()
  })
})

/** An element with a given box; jsdom lays nothing out. */
const doboz = (html: string, top: number, height: number) => {
  document.body.insertAdjacentHTML("beforeend", html)
  const el = document.body.lastElementChild as HTMLElement
  el.getBoundingClientRect = () =>
    ({ top, height, bottom: top + height }) as DOMRect
  return el
}

describe("the bottom of the screen", () => {
  afterEach(() => (document.body.innerHTML = ""))

  it("the tallest fixed bar at the bottom counts; a plain block and a slid-out bar do not", () => {
    doboz('<div data-also-sav style="position:fixed"></div>', 719, 81)
    expect(alsoSavMagassag(document, 800)).toBe(81)
    doboz('<div data-also-sav style="position:fixed"></div>', 500, 300)
    expect(alsoSavMagassag(document, 800)).toBe(300)
    document.body.innerHTML = ""
    doboz("<div data-also-sav></div>", 700, 100)
    doboz('<div data-also-sav style="position:fixed"></div>', 800, 81)
    expect(alsoSavMagassag(document, 800)).toBe(0)
  })

  it("the page's buy row in the bottom strip makes the figure step aside", () => {
    doboz('<button data-testid="add-product-button"></button>', 600, 50)
    expect(kosarSorLent(document, 800, 124)).toBe(false)
    document.body.innerHTML = ""
    doboz('<button data-testid="add-product-button"></button>', 640, 50)
    expect(kosarSorLent(document, 800, 124)).toBe(true)
    document.body.innerHTML = ""
    doboz('<button data-testid="add-product-button"></button>', 820, 50)
    expect(kosarSorLent(document, 800, 124)).toBe(false)
  })

  it("steps aside only while it would lie over a marked control: its box, its X or its drawing", () => {
    const teglalap = (
      el: Element,
      x: number,
      y: number,
      w: number,
      h: number,
    ) =>
      (el.getBoundingClientRect = () =>
        ({
          left: x,
          right: x + w,
          top: y,
          bottom: y + h,
          width: w,
          height: h,
        }) as DOMRect)
    document.body.innerHTML =
      '<div data-sarok-szabad><button id="nyil"></button></div><div class="sk-sarok"><div class="sk-rajz"></div><button class="sk-rejt"></button></div>'
    const [nyil, sarok, rajz, rejt] = [
      "#nyil",
      ".sk-sarok",
      ".sk-rajz",
      ".sk-rejt",
    ].map((q) => document.querySelector(q) as Element)
    // the phone's measured corner: 390 x 844
    teglalap(sarok, 298, 724, 84, 96)
    teglalap(rajz, 283, 709, 112, 112)
    teglalap(rejt, 291, 708, 44, 44)

    teglalap(nyil, 314, 705, 44, 44)
    expect(vezerloASarokban(document)).toBe(true)
    // left of the figure, and above it: nothing is covered
    teglalap(nyil, 200, 705, 44, 44)
    expect(vezerloASarokban(document)).toBe(false)
    teglalap(nyil, 314, 600, 44, 44)
    expect(vezerloASarokban(document)).toBe(false)
    // an unmarked button under the figure does not move it
    teglalap(nyil, 314, 705, 44, 44)
    document
      .querySelector("[data-sarok-szabad]")
      ?.removeAttribute("data-sarok-szabad")
    expect(vezerloASarokban(document)).toBe(false)
  })

  it("a block of text marked to stay readable moves the figure too (the order summary)", () => {
    const teglalap = (el: Element, y: number) =>
      (el.getBoundingClientRect = () =>
        ({
          left: 16,
          right: 374,
          top: y,
          bottom: y + 120,
          width: 358,
          height: 120,
        }) as DOMRect)
    document.body.innerHTML =
      '<dl id="osszesito" data-sarok-szoveg></dl><div class="sk-sarok"></div>'
    const [lista, sarok] = ["#osszesito", ".sk-sarok"].map(
      (q) => document.querySelector(q) as Element,
    )
    teglalap(sarok, 724)
    teglalap(lista, 700)
    expect(vezerloASarokban(document)).toBe(true)
    teglalap(lista, 400)
    expect(vezerloASarokban(document)).toBe(false)
  })
})
