import { cleanup, render, screen } from "@testing-library/react"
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
vi.mock("@lib/data/google-login", () => ({
  googleKezdes: vi.fn(),
  googleRegisztracioKuld: vi.fn(async () => null),
  googleElotoltElvetes: vi.fn(),
}))

import LoginTemplate from "@modules/account/templates/login-template"

afterEach(() => {
  cleanup()
  nav.kozeg = "hu"
  nav.google = null
  nav.vissza = null
})

const ELOTOLT = {
  email: "vevo@gmail.com",
  first_name: "Géza",
  last_name: "Kovács",
}

/**
 * A GOOGLE-REGISZTRACIO ELOTOLTVE (Balazs 2026-12-16 17:42, acrobot 75498). MI PIROSIT: ha a regisztracios nezet a Google-cimhez nem a Google nevevel es cimevel nyilik; ha a cim szerkesztheto
 * (a fiok arra a megerositett cimre jon letre, amit a Google adott); ha az ASZF-pipa nem kotelezo; ha jelszo-mezo is megjelenik (a belepes Google-lal megy); ha az elotoltes a `nincs-fiok` jelzes nelkul is
 * megnyilna (egy kozvetlen megnyitott belepo oldal); ha elotoltes nelkul a regi ut (Google-gomb + ASZF) eltunne; ha az `elvet` gomb nem kulon urlap (egy beagyazott urlap elrontana a kuldest).
 */
describe("az előtöltött Google-regisztráció", () => {
  it("opens the registration view with Google's name and address, the address read-only, the ASZF required, no password", () => {
    nav.google = "nincs-fiok"
    render(<LoginTemplate google googleElotolt={ELOTOLT} />)
    expect(screen.getByTestId("google-elotolt-urlap")).toBeTruthy()
    expect(
      (screen.getByTestId("google-last-name-input") as HTMLInputElement).value,
    ).toBe("Kovács")
    expect(
      (screen.getByTestId("google-first-name-input") as HTMLInputElement).value,
    ).toBe("Géza")
    const cim = screen.getByTestId("google-email-input") as HTMLInputElement
    expect(cim.value).toBe("vevo@gmail.com")
    expect(cim.readOnly).toBe(true)
    const pipa = screen.getByTestId(
      "google-elotolt-aszf-checkbox",
    ) as HTMLInputElement
    expect(pipa.required).toBe(true)
    expect(pipa.checked).toBe(false)
    expect(document.querySelector('input[type="password"]')).toBeNull()
    expect(screen.queryByTestId("google-gomb")).toBeNull()
    expect(screen.queryByTestId("register-button")).toBeNull()
    expect(screen.getByTestId("google-uzenet").textContent).toContain(
      "nem kell újra a Google-hoz fordulnod",
    )
  })

  it("the cancel button is its OWN form (a nested form would break the submit), with the segment", () => {
    nav.google = "nincs-fiok"
    render(<LoginTemplate google googleElotolt={ELOTOLT} />)
    const elvet = screen.getByTestId("google-elotolt-elvet")
    const urlap = elvet.closest("form")!
    expect(urlap).not.toBe(screen.getByTestId("google-elotolt-urlap"))
    expect(screen.getByTestId("google-elotolt-urlap").contains(elvet)).toBe(
      false,
    )
    expect(
      (urlap.querySelector('input[name="kozeg"]') as HTMLInputElement).value,
    ).toBe("hu")
  })

  it("without the `nincs-fiok` mark a prefill is not shown (the sign-in page stays)", () => {
    render(<LoginTemplate google googleElotolt={ELOTOLT} />)
    expect(screen.queryByTestId("google-elotolt-urlap")).toBeNull()
    expect(screen.getByTestId("google-gomb").textContent).toBe(
      "Belépés Google-fiókkal",
    )
  })

  it("without a prefill (expired cookie) the old way stands: the registration form and the Google button with its ASZF", () => {
    nav.google = "nincs-fiok"
    render(<LoginTemplate google />)
    expect(screen.queryByTestId("google-elotolt-urlap")).toBeNull()
    expect(screen.getByTestId("register-button")).toBeTruthy()
    expect(screen.getByTestId("google-gomb").textContent).toBe(
      "Regisztráció Google-fiókkal",
    )
    expect(screen.getByTestId("google-aszf-checkbox")).toBeTruthy()
  })
})

// mindkét űrlap (regisztráció, elvetés) tovább viszi a kosárból indult vevő visszaútját (kártya 125456f5)
describe("az előtöltött regisztráció a visszaúttal", () => {
  it("both forms send the listed key", () => {
    nav.google = "nincs-fiok"
    nav.vissza = "kosar"
    render(<LoginTemplate google googleElotolt={ELOTOLT} />)
    expect(
      Array.from(
        document.querySelectorAll<HTMLInputElement>('input[name="vissza"]'),
        (i) => i.value,
      ),
    ).toEqual(["kosar", "kosar"])
  })
})
