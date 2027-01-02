import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const hivas = vi.hoisted(() => ({
  nezet: vi.fn(),
  megnyitas: vi.fn(),
  push: vi.fn(),
}))
vi.mock("@lib/data/kosar-link", () => ({
  kosarLinkNezet: hivas.nezet,
  kosarLinkMegnyitas: hivas.megnyitas,
}))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  useRouter: () => ({ push: hivas.push }),
}))

import KosarLink from "."

/**
 * A TELEFONOS KOSÁR LAPJA. Ami pirosít: a token nem a töredékből jön; egyezés előtt a lap továbbvisz; hibás válasznál eltűnik
 * az űrlap; lezárt linknél marad az űrlap; a foglalt darabról a vevő nem értesül, mielőtt továbbmegy.
 */
const nezet = {
  ok: true,
  nezet: {
    items: [
      {
        product_title: "Kitalált pumpa",
        variant_title: "2000 l/h",
        thumbnail: null,
        quantity: 2,
        unit_price: 6000,
        total: 12000,
      },
    ],
    item_total: 12000,
    expires_at: "2027-01-08T10:00:00.000Z",
    answers: ["postal_code", "phone"],
  },
}

const szoveg = () => document.body.textContent?.replace(/\s/g, " ") ?? ""

const lap = async (toredek = "#titkos-token") => {
  window.history.replaceState(null, "", `/hu/kosar-link${toredek}`)
  render(<KosarLink countryCode="hu" />)
  await waitFor(() => expect(szoveg()).not.toContain("Betöltés"))
}

const valaszol = async (ertek: string) => {
  fireEvent.change(screen.getByTestId("kosar-link-mezo"), {
    target: { value: ertek },
  })
  fireEvent.submit(screen.getByTestId("kosar-link-mezo").closest("form")!)
}

beforeEach(() => {
  hivas.nezet.mockReset().mockResolvedValue(nezet)
  hivas.megnyitas.mockReset()
  hivas.push.mockReset()
})
afterEach(() => cleanup())

describe("telefonos kosár lapja", () => {
  it("a töredék tokenjével kéri le a tételeket, és még nem visz tovább", async () => {
    await lap()
    expect(hivas.nezet).toHaveBeenCalledWith("titkos-token")
    expect(szoveg()).toContain("Kitalált pumpa (2000 l/h) × 2")
    expect(
      screen.getByTestId("kosar-link-osszeg").textContent?.replace(/\s/g, " "),
    ).toBe("12 000 Ft")
    expect(szoveg()).toContain("A link 2027. január 8. végéig érvényes.")
    expect(hivas.megnyitas).not.toHaveBeenCalled()
    expect(hivas.push).not.toHaveBeenCalled()
  })

  it("egyezésnél a kosárra visz", async () => {
    hivas.megnyitas.mockResolvedValue({
      ok: true,
      masikKosar: false,
      foglalt: null,
    })
    await lap()
    await valaszol("1111")
    await waitFor(() => expect(hivas.push).toHaveBeenCalledWith("/hu/cart"))
    expect(hivas.megnyitas).toHaveBeenCalledWith("titkos-token", "1111", false)
  })

  it("nem egyező adatnál a mondat megjelenik, az űrlap marad", async () => {
    hivas.megnyitas.mockResolvedValue({
      ok: false,
      kulcs: "phoneCart.mismatch",
    })
    await lap()
    await valaszol("9999")
    await waitFor(() =>
      expect(screen.getByTestId("kosar-link-hiba").textContent).toContain(
        "nem egyezik",
      ),
    )
    expect(screen.getByTestId("kosar-link-mezo")).toBeTruthy()
    expect(hivas.push).not.toHaveBeenCalled()
  })

  it("ha a megnyitás közben zárult le a link, az űrlap eltűnik", async () => {
    hivas.megnyitas.mockResolvedValue({ ok: false, kulcs: "phoneCart.locked" })
    await lap()
    await valaszol("9999")
    await waitFor(() =>
      expect(screen.getByTestId("kosar-link-lezart").textContent).toContain(
        "lezárult",
      ),
    )
    expect(screen.queryByTestId("kosar-link-mezo")).toBeNull()
  })

  it("a foglalt egyedi darabot névvel mondja ki, és a vevő megy tovább", async () => {
    hivas.megnyitas.mockResolvedValue({
      ok: true,
      masikKosar: false,
      foglalt: 'unique_piece_held:[{"title":"Egyedi korall"}]',
    })
    await lap()
    await valaszol("1111")
    await waitFor(() =>
      expect(screen.getByTestId("kosar-link-foglalt").textContent).toContain(
        "más kosarában van: Egyedi korall",
      ),
    )
    expect(hivas.push).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Tovább a kosárhoz" }))
    expect(hivas.push).toHaveBeenCalledWith("/hu/cart")
  })

  it("másik kosárnál a vevő dönt, és csak a cserére nyílik meg", async () => {
    hivas.megnyitas
      .mockResolvedValueOnce({ ok: true, masikKosar: true })
      .mockResolvedValueOnce({ ok: true, masikKosar: false, foglalt: null })
    await lap()
    await valaszol("1111")
    await waitFor(() =>
      expect(screen.getByTestId("kosar-link-csere")).toBeTruthy(),
    )
    expect(hivas.push).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Lecserélem erre" }))
    await waitFor(() => expect(hivas.push).toHaveBeenCalledWith("/hu/cart"))
    expect(hivas.megnyitas).toHaveBeenLastCalledWith(
      "titkos-token",
      "1111",
      true,
    )
  })

  it("az üres kosárnál a mondat áll, űrlap nélkül", async () => {
    hivas.nezet.mockResolvedValue({
      ok: true,
      nezet: { ...nezet.nezet, items: [], item_total: 0 },
    })
    await lap()
    expect(screen.getByTestId("kosar-link-ures").textContent).toContain("üres")
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Telefonos rendelés",
    )
    expect(screen.queryByTestId("kosar-link-mezo")).toBeNull()
  })

  it("az egyváltozatos terméket egyszer nevezi meg", async () => {
    hivas.nezet.mockResolvedValue({
      ok: true,
      nezet: {
        ...nezet.nezet,
        items: [{ ...nezet.nezet.items[0], variant_title: "Kitalált pumpa" }],
      },
    })
    await lap()
    expect(screen.getByText(/Kitalált pumpa/).textContent).toBe(
      "Kitalált pumpa × 2",
    )
  })

  it.each([
    [["postal_code"], "Szállítási irányítószám"],
    [["phone"], "Telefonszám"],
    [["postal_code", "phone"], "Irányítószám vagy telefonszám"],
  ])("a mező felirata %j kosárnál", async (answers, felirat) => {
    hivas.nezet.mockResolvedValue({
      ok: true,
      nezet: { ...nezet.nezet, answers },
    })
    await lap()
    expect(
      screen.getByTestId("kosar-link-mezo").closest("label")!.textContent,
    ).toBe(felirat)
  })

  it("egy másik link ugyanabban a fülben tiszta lapot ad", async () => {
    hivas.megnyitas.mockResolvedValue({ ok: true, masikKosar: true })
    await lap()
    await valaszol("1111")
    await waitFor(() =>
      expect(screen.getByTestId("kosar-link-csere")).toBeTruthy(),
    )
    window.history.replaceState(null, "", "/hu/kosar-link#masik-token")
    fireEvent(window, new HashChangeEvent("hashchange"))
    await waitFor(() =>
      expect(hivas.nezet).toHaveBeenLastCalledWith("masik-token"),
    )
    await waitFor(() =>
      expect(screen.queryByTestId("kosar-link-csere")).toBeNull(),
    )
    expect(
      (screen.getByTestId("kosar-link-mezo") as HTMLInputElement).value,
    ).toBe("")
  })

  it.each([
    ["lejárt", "phoneCart.expired", "lejárt"],
    ["leadott", "phoneCart.completed", "már leadtad"],
    ["lecserélt", "phoneCart.superseded", "már nem érvényes"],
  ])("%s linknél csak a mondat áll", async (_nev, kulcs, resz) => {
    hivas.nezet.mockResolvedValue({ ok: false, kulcs })
    await lap()
    expect(screen.getByTestId("kosar-link-lezart").textContent).toContain(resz)
    expect(screen.queryByTestId("kosar-link-mezo")).toBeNull()
    // lezárt linknél a cím nem ígér kosarat
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Telefonos rendelés",
    )
  })

  it("töredék nélkül nincs hívás", async () => {
    await lap("")
    expect(hivas.nezet).not.toHaveBeenCalled()
    expect(screen.getByTestId("kosar-link-lezart").textContent).toContain(
      "nem található",
    )
  })
})
