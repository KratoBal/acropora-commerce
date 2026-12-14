import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const ajandekkartyaKosarba = vi.fn()
let orszagKod = "hu"

vi.mock("@lib/data/cart", () => ({
  ajandekkartyaKosarba: (...args: unknown[]) => ajandekkartyaKosarba(...args),
}))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: orszagKod }),
}))

import type { KirakatDizajn } from "@lib/util/ajandekkartya-dizajn"
import { AJANDEKKARTYA_DIZAJNOK } from "@lib/util/ajandekkartya-vasarlas"
import AjandekkartyaUrlap from "./ajandekkartya-urlap"

/* a próbakártyák, ahogy a lap adja, ha az OS még nem írt dizájnt */
const PROBA: KirakatDizajn[] = AJANDEKKARTYA_DIZAJNOK.map((d) => ({
  id: d.id,
  nev: d.id,
  kep: null,
  hatter: d.hatter,
}))

/*
  AZ AJÁNDÉKKÁRTYA ŰRLAPJA (fc2b3d19, S4). MI PIROSÍT: a választás nem úgy megy a webshopba, ahogy a vevő kérte (dizájn, címlet vagy
  más összeg, szöveg, Kitől, címzett vagy magamnak, a küldés budapesti ideje); a webshop elutasítása nem jelenik meg, vagy nem a
  vevő nyelvén; az előnézet nem a beírtat mutatja.
*/
afterEach(cleanup)
beforeEach(() => {
  ajandekkartyaKosarba.mockReset()
  orszagKod = "hu"
})

const ir = (testId: string, ertek: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value: ertek } })
const bekuld = () => fireEvent.submit(screen.getByTestId("ajandekkartya-urlap"))

describe("az ajándékkártya űrlapja", () => {
  it("az alapválasztás: az első dizájn, 10 000 Ft, a címzettnek, amint kifizették", async () => {
    ajandekkartyaKosarba.mockResolvedValue(undefined)
    render(<AjandekkartyaUrlap dizajnok={PROBA} />)
    ir("uzenet", "Boldog karácsonyt!")
    ir("kitol", "Anna")
    ir("cimzett", " cimzett@example.test ")
    bekuld()
    await waitFor(() => expect(ajandekkartyaKosarba).toHaveBeenCalledTimes(1))
    expect(ajandekkartyaKosarba).toHaveBeenCalledWith("hu", {
      design_id: "korall",
      amount: 10_000,
      message: "Boldog karácsonyt!",
      from_name: "Anna",
      recipient_email: "cimzett@example.test",
      to_self: false,
      send_at: null,
    })
  })

  it("más dizájn, más összeg, magamnak, megadott budapesti időpontban", async () => {
    ajandekkartyaKosarba.mockResolvedValue(undefined)
    render(<AjandekkartyaUrlap dizajnok={PROBA} />)
    fireEvent.click(screen.getByTestId("dizajn-unnepi"))
    fireEvent.click(screen.getByTestId("cimlet-mas"))
    ir("mas-osszeg", " 12345 ")
    fireEvent.click(screen.getByTestId("magamnak"))
    expect(screen.queryByTestId("cimzett")).toBeNull()
    fireEvent.click(screen.getByTestId("mikor-kesobb"))
    ir("kuldes-nap", "2026-12-24")
    ir("kuldes-ido", "08:00")
    bekuld()
    await waitFor(() => expect(ajandekkartyaKosarba).toHaveBeenCalledTimes(1))
    expect(ajandekkartyaKosarba.mock.calls[0]![1]).toMatchObject({
      design_id: "unnepi",
      amount: 12_345,
      recipient_email: null,
      to_self: true,
      send_at: "2026-12-24T07:00:00.000Z",
    })
  })

  it("egy címlet a választott összeg, a más összeg mezője eltűnik", async () => {
    ajandekkartyaKosarba.mockResolvedValue(undefined)
    render(<AjandekkartyaUrlap dizajnok={PROBA} />)
    fireEvent.click(screen.getByTestId("cimlet-mas"))
    ir("mas-osszeg", "7000")
    fireEvent.click(screen.getByTestId("cimlet-50000"))
    expect(screen.queryByTestId("mas-osszeg")).toBeNull()
    ir("cimzett", "a@b.test")
    bekuld()
    await waitFor(() => expect(ajandekkartyaKosarba).toHaveBeenCalledTimes(1))
    expect(ajandekkartyaKosarba.mock.calls[0]![1]).toMatchObject({
      amount: 50_000,
    })
  })

  it("nem szám a más összeg: nem megy a webshopba, és megmondja", () => {
    render(<AjandekkartyaUrlap dizajnok={PROBA} />)
    fireEvent.click(screen.getByTestId("cimlet-mas"))
    ir("mas-osszeg", "tízezer")
    ir("cimzett", "a@b.test")
    bekuld()
    expect(ajandekkartyaKosarba).not.toHaveBeenCalled()
    expect(screen.getByTestId("ajandekkartya-hiba").textContent).toMatch(
      /Ezt az összeget/,
    )
  })

  it("később, de nap nélkül: nem megy, és a küldés idejéről szól", () => {
    render(<AjandekkartyaUrlap dizajnok={PROBA} />)
    ir("cimzett", "a@b.test")
    fireEvent.click(screen.getByTestId("mikor-kesobb"))
    bekuld()
    expect(ajandekkartyaKosarba).not.toHaveBeenCalled()
    expect(screen.getByTestId("ajandekkartya-hiba").textContent).toMatch(
      /küldés időpontja/,
    )
  })

  it("a webshop elutasítása a vevő nyelvén áll ott", async () => {
    ajandekkartyaKosarba.mockResolvedValue({
      ok: false,
      kod: "giftCardPage.errorMixedCart",
    })
    orszagKod = "en-hu"
    render(<AjandekkartyaUrlap dizajnok={PROBA} />)
    ir("cimzett", "a@b.test")
    bekuld()
    await waitFor(() =>
      expect(screen.getByTestId("ajandekkartya-hiba").textContent).toMatch(
        /cart of its own/,
      ),
    )
  })

  it("az előnézet a választott összeget, az üzenetet és a Kitőlt mutatja", () => {
    render(<AjandekkartyaUrlap dizajnok={PROBA} />)
    fireEvent.click(screen.getByTestId("cimlet-20000"))
    ir("uzenet", "Sok szép korallt!")
    ir("kitol", "Béla")
    expect(screen.getByTestId("elonezet-osszeg").textContent).toMatch(/20\s000/)
    expect(screen.getByTestId("elonezet-uzenet").textContent).toBe(
      "Sok szép korallt!",
    )
    expect(screen.getByTestId("elonezet-kitol").textContent).toBe("Tőle: Béla")
    expect(screen.getByTestId("uzenet-szamlalo").textContent).toBe("17/200")
  })
  it("az OS dizájnjai: a kép a választóban és az előnézetben, a slug megy a webshopba", async () => {
    ajandekkartyaKosarba.mockResolvedValue(undefined)
    const os: KirakatDizajn[] = [
      {
        id: "fenyo",
        nev: "Fenyő",
        kep: "https://cdn.example.test/fenyo.webp",
        hatter: "red",
      },
      { id: "hal", nev: "Hal", kep: null, hatter: "blue" },
    ]
    render(<AjandekkartyaUrlap dizajnok={os} />)
    expect(screen.queryByTestId("dizajn-korall")).toBeNull()
    expect(screen.getByTestId("dizajn-fenyo").textContent).toBe("Fenyő")
    expect(screen.getByTestId("dizajn-fenyo-kep").getAttribute("src")).toBe(
      "https://cdn.example.test/fenyo.webp",
    )
    expect(screen.getByTestId("elonezet-kep").getAttribute("src")).toBe(
      "https://cdn.example.test/fenyo.webp",
    )
    expect(screen.getByTestId("elonezet-sotetites")).toBeTruthy()
    fireEvent.click(screen.getByTestId("dizajn-hal"))
    expect(screen.queryByTestId("dizajn-hal-kep")).toBeNull()
    expect(screen.queryByTestId("elonezet-kep")).toBeNull()
    expect(screen.queryByTestId("elonezet-sotetites")).toBeNull()
    ir("cimzett", "cimzett@example.test")
    bekuld()
    await waitFor(() => expect(ajandekkartyaKosarba).toHaveBeenCalledTimes(1))
    expect(ajandekkartyaKosarba.mock.calls[0][1].design_id).toBe("hal")
  })
})
