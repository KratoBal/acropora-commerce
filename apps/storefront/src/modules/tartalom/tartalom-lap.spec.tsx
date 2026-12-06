import { beforeEach, describe, expect, it, vi } from "vitest"

import type { TartalomOldal } from "@lib/data/tartalom"

const betoltes = vi.fn()
vi.mock("@lib/data/tartalom", () => ({
  tartalomHandleAlapjan: (...args: unknown[]) => betoltes(...args),
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
  useParams: () => ({ countryCode: "hu" }),
}))

import { tartalomLap, tartalomMetaadat } from "./tartalom-lap"

const oldal = (felulir: Partial<TartalomOldal> = {}): TartalomOldal => ({
  kind: "ARTICLE",
  handle: "vizcsere",
  title: "Vízcsere",
  summary: "Röviden.",
  cover_image_url: null,
  cover_image_alt: null,
  published_at: "2024-05-01T10:00:00.000Z",
  updated_at: null,
  seo_title: null,
  meta_description: null,
  body_html: "<p>Szöveg</p>",
  ...felulir,
})

beforeEach(() => betoltes.mockReset())

/**
 * A TARTALMI LAPOK KAPUI (d99794b8). MI PIROSIT: ha az angol szegmens megkapja a magyar tartalmat; ha egy cikk handle-je `/hu/rolunk`
 * alatt (vagy egy oldale a `/hu/tudastar/...` alatt) megnyilik: ket cim, egy tartalom; ha az ismeretlen vagy nem publikalt oldal (az
 * adatreteg `null`-ja) nem 404; ha a canonical nem a fajta szerinti cim; ha a cikk robotja nem indexelheto.
 */
describe("a tartalmi lapok kapui", () => {
  it("angol szegmensen 404, az adat lekérése nélkül", async () => {
    await expect(
      tartalomMetaadat("en-hu", "vizcsere", "ARTICLE"),
    ).rejects.toThrow("NEXT_NOT_FOUND")
    expect(betoltes).not.toHaveBeenCalled()
  })

  it("ismeretlen vagy nem publikált oldalra 404", async () => {
    betoltes.mockResolvedValue(null)
    await expect(tartalomMetaadat("hu", "nincs", "ARTICLE")).rejects.toThrow(
      "NEXT_NOT_FOUND",
    )
  })

  it("rossz fajtára 404 mindkét irányban", async () => {
    betoltes.mockResolvedValue(oldal({ kind: "PAGE", handle: "rolunk" }))
    await expect(tartalomMetaadat("hu", "rolunk", "ARTICLE")).rejects.toThrow(
      "NEXT_NOT_FOUND",
    )
    betoltes.mockResolvedValue(oldal())
    await expect(tartalomMetaadat("hu", "vizcsere", "PAGE")).rejects.toThrow(
      "NEXT_NOT_FOUND",
    )
  })

  it("a cikk canonical címe a Tudástár alatt áll, az oldalé a gyökér szegmensen", async () => {
    betoltes.mockResolvedValue(oldal())
    expect(
      (await tartalomMetaadat("hu", "vizcsere", "ARTICLE")).alternates
        ?.canonical,
    ).toBe("/hu/tudastar/vizcsere")
    betoltes.mockResolvedValue(oldal({ kind: "PAGE", handle: "rolunk" }))
    expect(
      (await tartalomMetaadat("hu", "rolunk", "PAGE")).alternates?.canonical,
    ).toBe("/hu/rolunk")
  })

  it("a saját SEO cím és leírás előnyt élvez, a robots indexelhető", async () => {
    betoltes.mockResolvedValue(
      oldal({ seo_title: "Saját cím", meta_description: "Saját leírás." }),
    )
    const meta = await tartalomMetaadat("hu", "vizcsere", "ARTICLE")
    expect(meta.title).toBe("Saját cím")
    expect(meta.description).toBe("Saját leírás.")
    expect(meta.robots).toEqual({ index: true, follow: true })
  })

  it("a lap a cikk JSON-LD-jét és a morzsát is kiírja, a cikk állandó oldalon nincs Article", async () => {
    betoltes.mockResolvedValue(oldal())
    const cikk = JSON.stringify(await tartalomLap("hu", "vizcsere", "ARTICLE"))
    expect(cikk).toContain("Article")
    expect(cikk).toContain("BreadcrumbList")
    betoltes.mockResolvedValue(oldal({ kind: "PAGE", handle: "rolunk" }))
    const lap = JSON.stringify(await tartalomLap("hu", "rolunk", "PAGE"))
    expect(lap).not.toContain('"Article"')
    expect(lap).toContain("BreadcrumbList")
  })
})

const BORITO = "https://commerce-stage.acropora.hu/static/1-blog-abc.jpg"

/**
 * A MEGOSZTASI KARTYA (d99794b8, a keresooldali lezaras). MI PIROSIT: ha a borito nem kerul az `og:image`-be; ha borito nelkul barmilyen kep
 * kerul oda; ha a cikk `og:type`-ja nem `article`, vagy az allando oldale nem `website`; ha a `published_at` nem lesz `publishedTime`, vagy
 * datum nelkul kitalalt ido all ott.
 */
describe("a megosztási kártya", () => {
  it("a borító az og:image, borító nélkül nincs kép", async () => {
    betoltes.mockResolvedValue(oldal({ cover_image_url: BORITO }))
    const og = (await tartalomMetaadat("hu", "vizcsere", "ARTICLE")).openGraph
    expect(og?.images).toEqual([BORITO])
    betoltes.mockResolvedValue(oldal())
    const nelkul = (await tartalomMetaadat("hu", "vizcsere", "ARTICLE"))
      .openGraph
    expect(nelkul?.images).toBeUndefined()
  })

  it("a cikk article típusú a megjelenés idejével, dátum nélkül idő nélkül", async () => {
    betoltes.mockResolvedValue(oldal())
    const og = (await tartalomMetaadat("hu", "vizcsere", "ARTICLE"))
      .openGraph as Record<string, unknown>
    expect(og.type).toBe("article")
    expect(og.publishedTime).toBe("2024-05-01T10:00:00.000Z")
    betoltes.mockResolvedValue(oldal({ published_at: null }))
    const datumNelkul = (await tartalomMetaadat("hu", "vizcsere", "ARTICLE"))
      .openGraph as Record<string, unknown>
    expect(datumNelkul.type).toBe("article")
    expect(datumNelkul).not.toHaveProperty("publishedTime")
  })

  it("az állandó oldal website marad, a borítója mégis a kép", async () => {
    betoltes.mockResolvedValue(
      oldal({ kind: "PAGE", handle: "rolunk", cover_image_url: BORITO }),
    )
    const og = (await tartalomMetaadat("hu", "rolunk", "PAGE"))
      .openGraph as Record<string, unknown>
    expect(og.type).toBe("website")
    expect(og).not.toHaveProperty("publishedTime")
    expect(og.images).toEqual([BORITO])
  })
})
