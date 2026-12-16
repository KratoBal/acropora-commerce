import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { szerverFa } from "@lib/teszt/szerver-fa"

const nav = vi.hoisted(() => ({ kozeg: "hu" }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: nav.kozeg }),
  useSearchParams: () => new URLSearchParams(""),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/hu/account/addresses",
}))
const muveletek = vi.hoisted(() => ({
  addCustomerAddress: vi.fn(),
  updateCustomerAddress: vi.fn(),
  deleteCustomerAddress: vi.fn(async () => undefined),
}))
vi.mock("@lib/data/customer", () => muveletek)
vi.mock("@modules/common/components/modal", () => {
  const Modal = ({
    isOpen,
    children,
    "data-testid": testId,
  }: {
    isOpen: boolean
    children: React.ReactNode
    "data-testid"?: string
  }) => (isOpen ? <div data-testid={testId}>{children}</div> : null)
  const Reszek = ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  )
  Modal.Title = Reszek
  Modal.Description = Reszek
  Modal.Body = Reszek
  Modal.Footer = Reszek
  return { default: Modal }
})

import AddressBook from "../address-book"

afterEach(() => {
  cleanup()
  nav.kozeg = "hu"
  vi.clearAllMocks()
})

// a regio rekordja egynyelvu (a teszt Medusaban "Hungary"): a felirat az oldal nyelvebol jon
const REGIO = {
  id: "reg_hu",
  countries: [{ iso_2: "hu", display_name: "Hungary" }],
} as never
const MENTETT = {
  id: "addr_1",
  address_name: "Otthon",
  first_name: "Anna",
  last_name: "Minta",
  address_1: "Minta utca 12.",
  postal_code: "1111",
  city: "Budapest",
  country_code: "hu",
  is_default_shipping: true,
}
const felulet = async (
  vevo: Record<string, unknown> = {
    first_name: "Balázs",
    last_name: "Kratochwill",
    phone: "+36201234567",
  },
  cimek: unknown[] = [],
) =>
  render(
    await szerverFa(
      <AddressBook
        customer={{ id: "cus_1", addresses: cimek, ...vevo } as never}
        region={REGIO}
        locale={nav.kozeg === "en-hu" ? "en" : "hu"}
      />,
    ),
  )
const ertek = (id: string) =>
  (screen.getByTestId(id) as HTMLInputElement | HTMLSelectElement).value
const sorrend = () =>
  Array.from(
    screen.getByTestId("address-name-row").querySelectorAll("input"),
  ).map((i) => i.name)

/**
 * A CIM FELVETELE ES SZERKESZTESE (Balazs 2026-12-16 19:18, acrobot 75503). MI PIROSIT: ha a nev es a telefonszam nem a fiok adataival elotoltve nyilik (a vevo mindent ujra beirna); ha az elotoltes egy hibas
 * kuldes UTAN is felulirja, amit a vevo beirt (kitorolt nev visszajonne); ha magyarul a keresztnev all elol; ha az orszag a regio egynyelvu rekordjabol "Hungary", nem az oldal nyelven "Magyarorszag"; ha az angol oldal is
 * magyarul irna.
 */
describe("a cím felvétele a fiók adataival előtöltve", () => {
  it("opens with the account's name and phone, the surname first, the country in the page's language", async () => {
    await felulet()
    fireEvent.click(screen.getByTestId("add-address-button"))
    expect(ertek("last-name-input")).toBe("Kratochwill")
    expect(ertek("first-name-input")).toBe("Balázs")
    expect(ertek("phone-input")).toBe("+36201234567")
    expect(sorrend()).toEqual(["last_name", "first_name"])
    const orszag = screen.getByTestId("country-select") as HTMLSelectElement
    expect(Array.from(orszag.options).map((o) => o.text)).toContain(
      "Magyarország",
    )
    expect(Array.from(orszag.options).map((o) => o.text)).not.toContain(
      "Hungary",
    )
  })

  it("an account with no name or phone opens empty (nothing invented)", async () => {
    await felulet({})
    fireEvent.click(screen.getByTestId("add-address-button"))
    expect(ertek("last-name-input")).toBe("")
    expect(ertek("first-name-input")).toBe("")
    expect(ertek("phone-input")).toBe("")
  })

  it("the English page puts the first name first and names the country in English", async () => {
    nav.kozeg = "en-hu"
    await felulet()
    fireEvent.click(screen.getByTestId("add-address-button"))
    expect(sorrend()).toEqual(["first_name", "last_name"])
    const orszag = screen.getByTestId("country-select") as HTMLSelectElement
    expect(Array.from(orszag.options).map((o) => o.text)).toContain("Hungary")
  })

  it("after a failed save the form refills from what the visitor typed, not from the account (a cleared name stays cleared)", async () => {
    muveletek.addCustomerAddress.mockImplementation(async () => ({
      success: false,
      error: "generic",
      ertekek: {
        first_name: "",
        last_name: "Kovács",
        phone: "",
        address_1: "",
      },
    }))
    await felulet()
    fireEvent.click(screen.getByTestId("add-address-button"))
    await act(async () => {
      fireEvent.submit(
        screen.getByTestId("address-name-input").closest("form")!,
      )
    })
    expect(ertek("last-name-input")).toBe("Kovács")
    expect(ertek("first-name-input")).toBe("")
    expect(ertek("phone-input")).toBe("")
  })

  it("the edit window shows the surname first too, with the saved address's own name (not the account's)", async () => {
    await felulet(undefined, [MENTETT])
    fireEvent.click(screen.getByTestId("address-edit-button"))
    expect(sorrend()).toEqual(["last_name", "first_name"])
    expect(ertek("last-name-input")).toBe("Minta")
    expect(ertek("first-name-input")).toBe("Anna")
  })
})
