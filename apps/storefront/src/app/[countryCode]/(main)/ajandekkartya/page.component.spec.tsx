import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const bolt = vi.hoisted(() => ({ valasz: vi.fn() }))
vi.mock("@lib/data/ajandekkartya-dizajnok", () => ({
  ajandekkartyaDizajnok: bolt.valasz,
}))
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return {
    vevoiForditas: async (nyelv: "hu" | "en") => translator(nyelv),
  }
})
vi.mock("@modules/ajandekkartya/ajandekkartya-urlap", () => ({
  default: ({ dizajnok }: { dizajnok: { id: string }[] }) => (
    <div data-testid="urlap">{dizajnok.map((d) => d.id).join(",")}</div>
  ),
}))

import AjandekkartyaOldal, { generateMetadata } from "./page"

const params = (countryCode: string) => ({
  params: Promise.resolve({ countryCode }),
})
afterEach(cleanup)

/**
 * AZ AJÁNDÉKKÁRTYA LAPJA, HA KÁRTYA MOST NEM VEHETŐ (7d973b2c). MI PIROSÍT: ha az űrlap vagy a három beépített próbakártya ott marad;
 * ha a lap vagy a leírása tovább ígéri a kártyát; ha a vehető állapotban az űrlap vagy a bolt dizájnja eltűnik.
 */
describe("az ajándékkártya oldala", () => {
  it.each([
    ["hu", "Ajándékkártya most nem vásárolható."],
    ["en-hu", "Gift cards are not on sale right now."],
  ])("nem vehető (%s): csak ezt mondja", async (nyelv, mondat) => {
    bolt.valasz.mockResolvedValue({ dizajnok: [], veheto: false })
    render(await AjandekkartyaOldal(params(nyelv)))
    expect(screen.getByTestId("ajandekkartya-bevezeto")).toHaveTextContent(
      mondat,
    )
    expect(screen.queryByTestId("urlap")).toBeNull()
    expect((await generateMetadata(params(nyelv))).description).toBe(mondat)
  })

  it("vehető: a bolt dizájnjai, vagy ha nincs, a próbakártyák", async () => {
    bolt.valasz.mockResolvedValue({
      dizajnok: [
        { slug: "fenyo", name_hu: "Fenyő", name_en: "Pine", image_url: null },
      ],
      veheto: true,
    })
    render(await AjandekkartyaOldal(params("hu")))
    expect(screen.getByTestId("urlap")).toHaveTextContent("fenyo")
    cleanup()
    bolt.valasz.mockResolvedValue({ dizajnok: [], veheto: true })
    render(await AjandekkartyaOldal(params("hu")))
    expect(screen.getByTestId("urlap").textContent?.split(",")).toHaveLength(3)
    expect(screen.getByTestId("ajandekkartya-bevezeto")).toHaveTextContent(
      "Lepj meg valakit",
    )
  })
})

// card 976dcdf5: the serif display face is the old look; fails if the A v2 page still carries it
describe("az ajándékkártya lap címe", () => {
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ["true", "pb-3 text-h1 text-tk-ink"],
    ["", "font-kiemelt"],
  ])("ACROPORA_A2_AKTIV=%s", async (kapcsolo, osztaly) => {
    vi.stubEnv("ACROPORA_A2_AKTIV", kapcsolo)
    bolt.valasz.mockResolvedValue({ dizajnok: [], veheto: false })
    render(await AjandekkartyaOldal(params("hu")))
    expect(screen.getByRole("heading", { level: 1 }).className).toContain(
      osztaly,
    )
  })
})
