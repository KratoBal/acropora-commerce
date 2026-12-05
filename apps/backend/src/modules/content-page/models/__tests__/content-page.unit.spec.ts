import ContentPage from "../content-page"
import ContentPageModuleService, {
  assertContentPageInput,
  type ContentPageInput,
} from "../../service"

/**
 * The model and the load's input guard, without a database (under `models/` for the same reason as the landing page test: `__tests__/`
 * directly under a module is matched by `test:integration:modules`, which needs a live PostgreSQL). What turns these red: a missing column, a
 * non unique `source_key` or handle (a second load would add a duplicate), a page written with a wrong kind, a handle that is not one URL
 * segment, an empty title or body, an old path that is not a path.
 */
const input = (over: Partial<ContentPageInput> = {}): ContentPageInput => ({
  kind: "ARTICLE",
  handle: "mi-is-az-az-icp-teszt",
  title: "Mi is az az ICP teszt?",
  seo_title: null,
  meta_description: null,
  summary: "Röviden.",
  body_html: "<p>Szöveg.</p>",
  cover_image_url: null,
  cover_image_alt: null,
  published_at: new Date("2026-09-25T00:00:00Z"),
  is_published: true,
  legacy_paths: ["/icp"],
  ...over,
})

describe("content page model", () => {
  const parsed = ContentPage.parse()
  const uniqueOn = (column: string) =>
    parsed.indexes.find(
      (i) => JSON.stringify(i.on) === JSON.stringify([column])
    )

  it("CP-MODEL: the columns, unique by the old address and by the handle among the live rows", () => {
    expect(Object.keys(parsed.schema).sort()).toEqual([
      "body_html",
      "cover_image_alt",
      "cover_image_url",
      "created_at",
      "deleted_at",
      "handle",
      "id",
      "is_published",
      "kind",
      "legacy_paths",
      "meta_description",
      "published_at",
      "seo_title",
      "source_key",
      "summary",
      "title",
      "updated_at",
    ])
    for (const column of ["source_key", "handle"]) {
      expect(uniqueOn(column)?.unique).toBe(true)
      expect(String(uniqueOn(column)?.where)).toContain("deleted_at IS NULL")
    }
  })
})

describe("assertContentPageInput", () => {
  const refused = (key: string, over: Partial<ContentPageInput> = {}) => {
    try {
      assertContentPageInput(key, input(over))
      return null
    } catch (error) {
      return (error as { type?: string }).type
    }
  }

  it("CP-INPUT-OK: an article, a page, the old path with a comma and a long slug", () => {
    expect(refused("/icp")).toBeNull()
    expect(
      refused("/spg/821031,2564399/Vizcsere-de-hogyan-csinaljam")
    ).toBeNull()
    expect(refused("/rolunk", { kind: "PAGE", handle: "rolunk" })).toBeNull()
  })

  it("CP-INPUT-REFUSE: a wrong kind, a bad handle, an empty title or body, a bad old path", () => {
    for (const bad of [
      refused("/icp", { kind: "BLOG" as never }),
      refused("/icp", { handle: "Nagy Betus" }),
      refused("/icp", { handle: "a/b" }),
      refused("/icp", { handle: "-icp" }),
      refused("/icp", { handle: "icp--teszt" }),
      refused("/icp", { handle: "" }),
      refused("/icp", { title: "   " }),
      refused("/icp", { body_html: "" }),
      refused("/icp", { legacy_paths: ["icp"] }),
      refused("/icp", { legacy_paths: ["/icp?x=1"] }),
      refused("icp"),
      refused("/ icp"),
    ])
      expect(bad).toBe("invalid_data")
  })
})

describe("upsertContentPageBySource", () => {
  type Row = Record<string, unknown> & { id: string; source_key: string }
  const fake = (existing: Row | null) => {
    const calls: string[] = []
    const self = {
      listContentPages: async (filter: { source_key: string }) => {
        calls.push(`list:${filter.source_key}`)
        return existing && existing.source_key === filter.source_key
          ? [existing]
          : []
      },
      createContentPages: async (rows: Row[]) => {
        calls.push("create")
        return rows.map((r, i) => ({ ...r, id: `cpage_new${i}` }))
      },
      updateContentPages: async (rows: Row[]) => {
        calls.push("update")
        return rows
      },
    }
    return { self, calls }
  }
  const upsert = (self: unknown, key: string, value: ContentPageInput) =>
    ContentPageModuleService.prototype.upsertContentPageBySource.call(
      self as never,
      key,
      value
    )

  it("CP-UPSERT-CREATE: a page not loaded yet is created under its old address", async () => {
    const { self, calls } = fake(null)
    const result = await upsert(self, "/icp", input())
    expect(calls).toEqual(["list:/icp", "create"])
    expect(result.created).toBe(true)
    expect(result.page).toMatchObject({
      source_key: "/icp",
      handle: "mi-is-az-az-icp-teszt",
    })
  })

  it("CP-UPSERT-AGAIN: a second load of the same old address updates the same record, it adds none", async () => {
    const { self, calls } = fake({ id: "cpage_1", source_key: "/icp" })
    const result = await upsert(self, "/icp", input({ title: "Új cím" }))
    expect(calls).toEqual(["list:/icp", "update"])
    expect(result.created).toBe(false)
    expect(result.page).toMatchObject({ id: "cpage_1", title: "Új cím" })
  })

  it("CP-UPSERT-GUARD: a bad input is refused before the database is asked", async () => {
    const { self, calls } = fake(null)
    await expect(
      upsert(self, "/icp", input({ handle: "Rossz Cím" }))
    ).rejects.toMatchObject({
      type: "invalid_data",
    })
    expect(calls).toEqual([])
  })

  it("CP-UPSERT-COPY: the old paths are copied, not shared with the caller's array", async () => {
    const { self } = fake(null)
    const legacy = ["/icp"]
    const result = await upsert(self, "/icp", input({ legacy_paths: legacy }))
    expect((result.page as { legacy_paths: string[] }).legacy_paths).not.toBe(
      legacy
    )
  })
})
