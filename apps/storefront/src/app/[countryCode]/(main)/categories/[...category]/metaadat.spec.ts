import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * A KATEGORIA-LAP generateMetadata-JA, A KATEGORIA-KEZELO SEO MEZOIVEL (card adf9ee85).
 *
 * A lap sajat `generateMetadata`-ja fut, a kategoria-lekeres kifigurazva. MI PIROSIT: ha a kitoltott `seo_title` nem a cim, vagy a
 * `seo_description` nem a leiras; ha hianyzo vagy ures metaadatnal (a vetites elott, ma a stage minden kategoriajan) nem a regi cim
 * (`<nev> | <bolt>`) es a regi leiras (a `description`, vagy a nevvel kepzett mondat) allna.
 */
const adat = vi.hoisted(() => ({
  kategoria: null as Record<string, unknown> | null,
}))

vi.mock("@lib/data/categories", () => ({
  getCategoryByHandle: async () => adat.kategoria,
  listCategories: async () => [],
}))
vi.mock("@lib/data/regions", () => ({ listRegions: async () => [] }))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))
vi.mock("@modules/categories/templates/kategoria-lap-torzs", () => ({
  kategoriaLapTorzs: () => null,
}))

import { generateMetadata } from "./page"

const props = {
  params: Promise.resolve({ countryCode: "hu", category: ["halak"] }),
}

beforeEach(() => {
  adat.kategoria = {
    id: "pcat_1",
    name: "Halak",
    handle: "halak",
    description: "Tengeri halak a budapesti boltból.",
    metadata: null,
  }
})

describe("a kategoria-lap metaadata", () => {
  it("no category-manager metadata: the old title and the category's own description", async () => {
    const meta = await generateMetadata(props)
    expect(meta.title).toBe("Halak | Acropora")
    expect(meta.description).toBe("Tengeri halak a budapesti boltból.")
  })

  it('empty strings (the projection writes an unset field as ""): still the old title and description', async () => {
    adat.kategoria!.metadata = { seo_title: " ", seo_description: "" }
    const meta = await generateMetadata(props)
    expect(meta.title).toBe("Halak | Acropora")
    expect(meta.description).toBe("Tengeri halak a budapesti boltból.")
  })

  it("the filled SEO title and description win, in the page and in the Open Graph block", async () => {
    adat.kategoria!.metadata = {
      seo_title: "Tengeri halak vásárlása | Acropora",
      seo_description: "Egészséges, karanténozott tengeri halak.",
    }
    const meta = await generateMetadata(props)
    expect(meta.title).toBe("Tengeri halak vásárlása | Acropora")
    expect(meta.description).toBe("Egészséges, karanténozott tengeri halak.")
    expect(meta.openGraph?.title).toBe("Tengeri halak vásárlása | Acropora")
  })
})
