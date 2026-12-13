import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const adat = vi.hoisted(() => ({ legutobbiVideok: vi.fn() }))
vi.mock("./videok", async (eredeti) => ({
  ...(await eredeti<typeof import("./videok")>()),
  legutobbiVideok: adat.legutobbiVideok,
}))
vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})

import YoutubeSor from "./index"

beforeEach(() => adat.legutobbiVideok.mockReset())
afterEach(cleanup)

/**
 * A YOUTUBE-SOR (3. kor). MI PIROSIT: ha a video kepe nem az azonositobol epulo i.ytimg.com cim lenne; ha a link nem a youtube.com megnezesi cime, uj lapon, `noopener noreferrer`-rel;
 * ha ures feedbol ures cim vagy doboz maradna; ha a csatorna-link a csatornara nem mutatna; ha a datum nem a feed napja lenne (UTC); ha az angol oldal magyarul irna.
 */
describe("YoutubeSor", () => {
  it("each video: thumbnail from the id, external link in a new tab, title and day", async () => {
    adat.legutobbiVideok.mockResolvedValue([
      { id: "abcdefghijk", title: "Első adás", published: "2026-12-12" },
    ])
    render(await YoutubeSor({ countryCode: "hu" }))
    const link = screen.getByTestId("uj-youtube-video")
    expect(link.getAttribute("href")).toBe(
      "https://www.youtube.com/watch?v=abcdefghijk",
    )
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toBe("noopener noreferrer")
    expect(link.querySelector("img")?.getAttribute("src")).toBe(
      "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
    )
    expect(link.textContent).toContain("Első adás")
    expect(link.textContent).toContain("2026")
    expect(link.textContent).toContain("december")
    expect(
      screen.getByRole("heading", { name: "Legutóbbi videóink" }),
    ).toBeTruthy()
    const csatorna = screen.getByRole("link", {
      name: /Az összes videó a YouTube-on/,
    })
    expect(csatorna.getAttribute("href")).toBe(
      "https://www.youtube.com/channel/UCtQwjyC9gaFl2kPsp5ZVxZQ",
    )
    expect(csatorna.getAttribute("rel")).toBe("noopener noreferrer")
  })

  it("nothing at all without videos, not an empty heading", async () => {
    adat.legutobbiVideok.mockResolvedValue([])
    expect(await YoutubeSor({ countryCode: "hu" })).toBeNull()
  })

  it("the English page speaks English", async () => {
    adat.legutobbiVideok.mockResolvedValue([
      { id: "abcdefghijk", title: "T", published: "2026-12-12" },
    ])
    render(await YoutubeSor({ countryCode: "en-hu" }))
    expect(
      screen.getByRole("heading", { name: "Our latest videos" }),
    ).toBeTruthy()
  })

  // Balazs 2026-12-13 19:00 UTC ("ezek legyenek ugyanolyan magasak"): a ketsoros cimu kartya magasabb volt a tobbinel
  it("the cards stretch to the height of the row, and the title area is two lines tall whatever the title", async () => {
    adat.legutobbiVideok.mockResolvedValue([
      { id: "abcdefghijk", title: "Rövid", published: "2026-12-12" },
      {
        id: "bcdefghijkl",
        title:
          "Egy nagyon hosszú cím, ami két sorba tördelődik a kártyán belül",
        published: "2026-12-11",
      },
    ])
    render(await YoutubeSor({ countryCode: "hu" }))
    for (const kartya of screen.getAllByTestId("uj-youtube-video")) {
      expect(kartya.className).toContain("h-full")
      expect(kartya.className).toContain("flex-col")
      expect(kartya.parentElement!.className).toContain("flex")
      expect(kartya.querySelector("p")!.className).toContain("min-h-10")
    }
  })
})
