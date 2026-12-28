import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const nav = vi.hoisted(() => ({
  kozeg: "hu",
  google: null as string | null,
  vissza: null as string | null,
}))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: nav.kozeg }),
  useSearchParams: () =>
    new URLSearchParams(
      [
        nav.google ? `google=${nav.google}` : "",
        nav.vissza ? `vissza=${nav.vissza}` : "",
      ]
        .filter(Boolean)
        .join("&"),
    ),
}))
vi.mock("@lib/data/customer", () => ({ login: vi.fn(), signup: vi.fn() }))
vi.mock("@lib/data/google-login", () => ({ googleKezdes: vi.fn() }))

import { ADATKEZELES_CIM, ASZF_CIM } from "@lib/util/aszf"
import LoginTemplate from "@modules/account/templates/login-template"

afterEach(() => {
  cleanup()
  nav.kozeg = "hu"
  nav.google = null
  nav.vissza = null
})

/**
 * A GOOGLE-GOMB A BELEPO ES A REGISZTRACIOS OLDALON (card 28d69de0, 2. szelet). MI PIROSIT: ha a gomb a backend kapcsolo nelkul is megjelenik; ha a belepo oldal gombja `regisztracio` modban kuldene (fiokot hozna letre ASZF nelkul); ha a regisztracios
 * oldalon nincs ott az ASZF-mondat a gomb alatt, vagy nem az ASZF-re / adatkezelesre visz; ha a szegmens nem az oldalé; ha a "nincs fiok" kimenet nem a regisztracios nezetre visz; ha a kimenet-uzenet nem a vevo nyelven all.
 */
describe("a Google-gomb a belépő oldalon", () => {
  it("without the backend switch there is no button", () => {
    render(<LoginTemplate />)
    expect(screen.queryByTestId("google-gomb")).toBeNull()
  })

  it("the sign-in page's button starts a SIGN-IN (it never creates an account), in the page's segment", () => {
    render(<LoginTemplate google />)
    expect(screen.getByTestId("google-gomb").textContent).toBe(
      "Belépés Google-fiókkal",
    )
    const urlap = screen.getByTestId("google-urlap")
    expect(
      (urlap.querySelector('input[name="mod"]') as HTMLInputElement).value,
    ).toBe("belepes")
    expect(
      (urlap.querySelector('input[name="kozeg"]') as HTMLInputElement).value,
    ).toBe("hu")
    expect(screen.queryByTestId("google-aszf")).toBeNull()
  })

  it("the registration page's button creates, and sits under the SAME required ÁSZF checkbox as the password registration", () => {
    render(<LoginTemplate google />)
    fireEvent.click(screen.getByTestId("register-button"))
    expect(screen.getByTestId("google-gomb").textContent).toBe(
      "Regisztráció Google-fiókkal",
    )
    const urlap = screen.getByTestId("google-urlap")
    expect(
      (urlap.querySelector('input[name="mod"]') as HTMLInputElement).value,
    ).toBe("regisztracio")
    // a jelolonegyzet az URLAPON BELUL all (a gomb elkuldi), kotelezo, es UGYANAZ a szoveg es link, mint a jelszavas regisztracion
    const pipa = screen.getByTestId("google-aszf-checkbox") as HTMLInputElement
    expect(urlap.contains(pipa)).toBe(true)
    expect(pipa.required).toBe(true)
    expect(pipa.name).toBe("aszf")
    const jelszavas = screen.getByTestId("aszf-checkbox")
    expect(pipa.closest("label")!.textContent).toBe(
      jelszavas.closest("label")!.textContent,
    )
    const hrefek = Array.from(pipa.closest("label")!.querySelectorAll("a")).map(
      (a) => a.getAttribute("href"),
    )
    expect(hrefek).toEqual([ASZF_CIM, ADATKEZELES_CIM])
  })

  it("the sign-in page's button has no checkbox (it never creates an account)", () => {
    render(<LoginTemplate google />)
    expect(screen.queryByTestId("google-aszf-checkbox")).toBeNull()
  })

  it("the English page posts the English segment and speaks English", () => {
    nav.kozeg = "en-hu"
    render(<LoginTemplate google />)
    expect(screen.getByTestId("google-gomb").textContent).toBe(
      "Sign in with Google",
    )
    expect(
      (
        screen
          .getByTestId("google-urlap")
          .querySelector('input[name="kozeg"]') as HTMLInputElement
      ).value,
    ).toBe("en-hu")
  })

  for (const [kimenet, resz] of [
    ["level", "megerősítő levél"],
    ["nincs-level", "nem küldhető el"],
    ["osszekotve", "kapcsolódott"],
    ["ervenytelen", "érvénytelen"],
    ["aszf", "fogadd el"],
    ["hiba", "nem sikerült"],
  ] as const)
    it(`the outcome "${kimenet}" is told on the sign-in view`, () => {
      nav.google = kimenet
      render(<LoginTemplate google />)
      expect(screen.getByTestId("google-uzenet").textContent).toContain(resz)
    })

  it("the outcome 'nincs-fiok' lands on the registration view (that is where the Google account can ask for one)", () => {
    nav.google = "nincs-fiok"
    render(<LoginTemplate google />)
    expect(screen.getByTestId("google-gomb").textContent).toBe(
      "Regisztráció Google-fiókkal",
    )
  })

  it("the outcome 'aszf' (a registration without the tick reached the server) lands on the registration view and says what is missing", () => {
    nav.google = "aszf"
    render(<LoginTemplate google />)
    expect(screen.getByTestId("google-gomb").textContent).toBe(
      "Regisztráció Google-fiókkal",
    )
    expect(screen.getByTestId("google-uzenet").textContent).toContain(
      "fogadd el",
    )
  })

  it("a signed-in outcome ('ok') and an unknown value say nothing", () => {
    nav.google = "ok"
    const { unmount } = render(<LoginTemplate google />)
    expect(screen.queryByTestId("google-uzenet")).toBeNull()
    unmount()
    nav.google = "valami-mas"
    render(<LoginTemplate google />)
    expect(screen.queryByTestId("google-uzenet")).toBeNull()
  })
})

// a kosárból indult belépésnél a gomb a visszautat is elküldi; ami nincs a zárt listán, azt nem (kártya 125456f5)
describe("a Google-gomb a visszaúttal", () => {
  const mezo = () =>
    screen
      .getByTestId("google-urlap")
      .querySelector<HTMLInputElement>('input[name="vissza"]')

  it("sends the listed key with the form", () => {
    nav.vissza = "kosar"
    render(<LoginTemplate google />)
    expect(mezo()?.value).toBe("kosar")
  })

  it("sends nothing otherwise", () => {
    nav.vissza = "https://example.com"
    render(<LoginTemplate google />)
    expect(mezo()).toBeNull()
  })
})
