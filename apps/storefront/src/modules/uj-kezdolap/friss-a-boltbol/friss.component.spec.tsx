import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@lib/i18n/vevoi-forditas", async () => {
  const { translator } = await import("@lib/i18n/dictionary")
  return { vevoiForditas: async (l: "hu" | "en") => translator(l) }
})

import FrissABoltbol from "./index"

afterEach(cleanup)

const poszt = (over: Record<string, unknown> = {}) => ({
  image_url: "https://os.example/public/article-images/img_1",
  text: "Friss szállítmány érkezett.",
  url: "https://www.facebook.com/acropora/posts/1",
  published_at: "2026-12-13T10:00:00Z",
  ...over,
})
const tartalom = (fresh: unknown, facebook: string | null = null) =>
  ({
    texts: {},
    slides: null,
    fresh_posts: fresh,
    footer: {
      intro: "",
      columns: [],
      social: { facebook, instagram: null, youtube: null },
      bottom_text: "",
    },
  }) as never

/**
 * A FRISS A BOLTBOL SOR (cac48419). MI PIROSIT: ha a kep nem az OS cimerol, a link nem a poszt Facebook-cime, uj lapon, `noopener noreferrer`-rel; ha az oldal-link nem a lablec Facebook-cimere mutatna
 * (vagy nem Facebook-cim eseten is megjelenne); ha nincs poszt, mégis cim maradna; ha a rossz posztbol link lenne; ha a nap/szoveg hianyozna; ha az angol oldal magyarul irna.
 */
describe("FrissABoltbol", () => {
  it("each post: the OS image, the excerpt, the day, an external link in a new tab", async () => {
    render(
      await FrissABoltbol({ countryCode: "hu", tartalom: tartalom([poszt()]) }),
    )
    const link = screen.getByTestId("uj-friss-poszt")
    expect(link.getAttribute("href")).toBe(
      "https://www.facebook.com/acropora/posts/1",
    )
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toBe("noopener noreferrer")
    expect(link.querySelector("img")?.getAttribute("src")).toBe(
      "https://os.example/public/article-images/img_1",
    )
    expect(link.textContent).toContain("Friss szállítmány érkezett.")
    expect(link.textContent).toContain("2026")
    expect(link.textContent).toContain("december")
    expect(
      screen.getByRole("heading", { name: /Friss a boltból/ }),
    ).toBeTruthy()
  })

  it("the page link comes from the footer's Facebook address, only when it is one", async () => {
    render(
      await FrissABoltbol({
        countryCode: "hu",
        tartalom: tartalom([poszt()], "https://www.facebook.com/acropora"),
      }),
    )
    expect(screen.getByTestId("uj-friss-oldal").getAttribute("href")).toBe(
      "https://www.facebook.com/acropora",
    )
    cleanup()
    render(
      await FrissABoltbol({
        countryCode: "hu",
        tartalom: tartalom([poszt()], "https://evil.example/acropora"),
      }),
    )
    expect(screen.queryByTestId("uj-friss-oldal")).toBeNull()
    cleanup()
    render(
      await FrissABoltbol({
        countryCode: "hu",
        tartalom: tartalom([poszt()], null),
      }),
    )
    expect(screen.queryByTestId("uj-friss-oldal")).toBeNull()
  })

  it("nothing at all without a usable post, not an empty heading", async () => {
    for (const fresh of [
      null,
      undefined,
      [],
      [poszt({ url: "https://evil.example/x" })],
    ])
      expect(
        await FrissABoltbol({ countryCode: "hu", tartalom: tartalom(fresh) }),
      ).toBeNull()
    expect(
      await FrissABoltbol({ countryCode: "hu", tartalom: null }),
    ).toBeNull()
  })

  it("a post of only a picture shows no text line; the English page speaks English", async () => {
    render(
      await FrissABoltbol({
        countryCode: "en-hu",
        tartalom: tartalom([poszt({ text: "" })]),
      }),
    )
    expect(
      screen.getByRole("heading", { name: /Fresh from the shop/ }),
    ).toBeTruthy()
    expect(
      screen.getByTestId("uj-friss-poszt").querySelectorAll("p"),
    ).toHaveLength(1)
  })

  /*
    A SOR A TOBBI SOR KARTYA-SZEREPEBEN (Picasso Megjelenes; a #1002 a 4 px-es, keretes regi a2 kartyaval keszult): ugyanaz a KARTYA (10 px, arnyek), hoverre -4 px es a kep x1,04, csokkentett mozgasnal nem; a link a kozos LINK. MI PIROSIT: ha
    a regi 4 px-es kerettel megjelenik; ha a hover-mozgas hianyzik; ha a "Mind" link nem a kozos LINK.
  */
  it("the post cards are the shared card role, not the old 4 px bordered one", async () => {
    render(
      await FrissABoltbol({
        countryCode: "hu",
        tartalom: tartalom([poszt()], "https://www.facebook.com/acropora"),
      }),
    )
    const kartya = screen.getByTestId("uj-friss-poszt")
    expect(kartya.className).toContain("rounded-[var(--r-card)]")
    expect(kartya.className).toContain("shadow-[var(--sh-1)]")
    expect(kartya.className).not.toContain("rounded-[4px]")
    expect(kartya.className).not.toContain("border-a2-line")
    expect(kartya.className).toContain("hover:-translate-y-1")
    expect(kartya.className).toContain("motion-reduce:hover:translate-y-0")
    expect(kartya.querySelector("img")?.className).toContain(
      "group-hover:scale-[1.04]",
    )
    // a "Mind" link a kozos LINK (tinta, alahuzas), nem a regi narancs
    const oldal = screen.getByTestId("uj-friss-oldal")
    expect(oldal.className).toContain("underline")
    expect(oldal.className).not.toContain("a2-orange")
  })
})
