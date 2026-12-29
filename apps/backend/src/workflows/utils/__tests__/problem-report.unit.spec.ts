import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

import { ORDER_PROBLEM_REPORT_MODULE } from "../../../modules/order-problem-report"
import {
  accessibleOrder,
  createReport,
  listReportsForOs,
  markPulled,
  photoFolderOf,
  releaseStaleClaims,
  STALE_CLAIM_MS,
  storePhoto,
  storePhotoWithinCap,
  unattachedPhotoCount,
} from "../problem-report/report"

/*
  WHAT TURNS THIS RED (V1.2, the Medusa side). A customer reaching an order with the wrong address, or another
  customer's items or photos in a report; a photo a report already took taken twice; more than five photos; a
  photo stored under a name the browser chose, or in a folder derivable from the order id; a report that reaches
  the OS without its photos; a second `pulled` changing anything.
*/
type Row = Record<string, any>

function fakeContainer(orders: Row[]) {
  const reports: Row[] = []
  const images: Row[] = []
  const files: Row[] = []
  const deletedFiles: string[] = []
  // a test sets this to let "another request" act between a report's check and its claim
  const hooks: { beforeClaim?: () => void; beforeAttach?: () => void; failCreate?: boolean } = {}
  const created = { count: 0 }
  let seq = 0
  const matches = (row: Row, filter: Row) =>
    Object.entries(filter).every(([key, value]) =>
      Array.isArray(value) ? value.includes(row[key]) : value === null ? row[key] == null : row[key] === value,
    )
  const service = {
    createOrderProblemImages: async (data: Row) => {
      const row = { id: `img_${++seq}`, created_at: new Date(Date.UTC(2026, 10, 4, 10, 0, seq)), ...data }
      images.push(row)
      return row
    },
    listOrderProblemImages: async (filter: Row, config?: Row) => {
      const rows = images.filter((row) => matches(row, filter))
      // the real list honours the order option: oldest first, the id as the tie-break
      if (config?.order?.created_at === "ASC")
        rows.sort((a, b) => a.created_at - b.created_at || String(a.id).localeCompare(String(b.id)))
      return rows
    },
    deleteOrderProblemImages: async (id: string) => {
      images.splice(
        images.findIndex((row) => row.id === id),
        1,
      )
    },
    deleteOrderProblemReports: async (id: string) => {
      reports.splice(
        reports.findIndex((row) => row.id === id),
        1,
      )
    },
    updateOrderProblemImages: async (data: Row) =>
      Object.assign(
        images.find((row) => row.id === data.id)!,
        data,
      ),
    createOrderProblemReports: async (data: Row) => {
      created.count++
      if (hooks.failCreate) throw new Error("create failed")
      const row = { id: `rep_${++seq}`, created_at: new Date("2026-11-04T10:00:00Z"), pulled_at: null, ...data }
      reports.push(row)
      return row
    },
    listOrderProblemReports: async (filter: Row, config?: Row) =>
      reports.filter((row) => matches(row, filter)).slice(0, config?.take ?? 1000),
    updateOrderProblemReports: async (data: Row) =>
      Object.assign(
        reports.find((row) => row.id === data.id)!,
        data,
      ),
  }
  const container = {
    resolve: (key: string) => {
      if (key === ContainerRegistrationKeys.QUERY)
        return {
          graph: async (q: { filters: { display_id: number } }) => ({
            data: orders.filter((order) => order.display_id === q.filters.display_id),
          }),
        }
      if (key === ContainerRegistrationKeys.PG_CONNECTION)
        return {
          // the two statements the report flow sends, read by their binding order
          raw: async (sql: string, bindings: string[]) => {
            if (/SET report_id = \?, updated_at = now\(\) WHERE report_id = \?/.test(sql)) {
              // the hand-over of a claim to the report that now exists
              hooks.beforeAttach?.()
              const [reportId, claimId] = bindings
              for (const row of images) if (row.report_id === claimId) row.report_id = reportId
              return { rows: [] }
            }
            if (/SET report_id = \?, updated_at/.test(sql)) {
              hooks.beforeClaim?.()
              const [reportId, ...rest] = bindings
              const orderId = rest.pop()
              const taken = images.filter(
                (row) => rest.includes(row.id) && row.order_id === orderId && row.report_id == null,
              )
              for (const row of taken) row.report_id = reportId
              return { rows: taken.map((row) => ({ id: row.id })) }
            }
            if (/left\(report_id, 6\) = 'claim_'/.test(sql)) {
              // the cleanup of abandoned claims: the cutoff is the only binding
              const cutoff = bindings[0] as unknown as Date
              const freed = images.filter(
                (row) =>
                  String(row.report_id ?? "").startsWith("claim_") && new Date(row.updated_at ?? 0) < cutoff,
              )
              for (const row of freed) row.report_id = null
              return { rows: freed.map((row) => ({ id: row.id })) }
            }
            if (/SET report_id = NULL/.test(sql)) {
              for (const row of images) if (row.report_id === bindings[0]) row.report_id = null
              return { rows: [] }
            }
            throw new Error(`unexpected statement ${sql}`)
          },
        }
      if (key === Modules.FILE)
        return {
          createFiles: async (data: Row) => {
            files.push(data)
            return { id: data.filename, url: `https://shop.example/static/${data.filename}` }
          },
          deleteFiles: async (ids: string[]) => {
            deletedFiles.push(...ids)
          },
        }
      if (key === ORDER_PROBLEM_REPORT_MODULE) return service
      throw new Error(`unexpected resolve ${key}`)
    },
  } as never
  return { container, reports, images, files, deletedFiles, hooks, created }
}

const ORDER = { id: "order_1", display_id: 1042, email: "Vevo@Example.hu", items: [{ id: "item_1" }, { id: "item_2" }] }
const OTHER = { id: "order_2", display_id: 1043, email: "mas@example.hu", items: [{ id: "item_9" }] }
const input = {
  kind: "item_damaged" as const,
  itemIds: ["item_1"],
  receivedAt: null,
  description: "Törött",
  phone: null,
  photoIds: [] as string[],
}

describe("accessibleOrder", () => {
  it("opens with the right pair, whatever the address's case and spaces, and lists the line ids", async () => {
    const { container } = fakeContainer([ORDER])
    expect(await accessibleOrder(container, 1042, "  vevo@example.hu ")).toEqual({
      id: "order_1",
      itemIds: ["item_1", "item_2"],
      // what the acknowledgement mail needs: the number and the order's own address
      displayId: 1042,
      email: "Vevo@Example.hu",
    })
  })

  // a1d72bd4: a withdrawal cannot name the cash on delivery fee's line, so the opened order says which it is
  it("names the cash on delivery fee's line among the ids", async () => {
    const fee = { id: "item_fee", metadata: { acropora_line_item_kind: "fee", fee_type: "cash_on_delivery" } }
    const { container } = fakeContainer([{ ...ORDER, items: [...ORDER.items, fee] }])
    expect(await accessibleOrder(container, 1042, "vevo@example.hu")).toMatchObject({
      itemIds: ["item_1", "item_2", "item_fee"],
      codFeeItemIds: ["item_fee"],
    })
  })

  it("is null for a wrong address, an unknown number, a malformed number and an empty address", async () => {
    const { container } = fakeContainer([ORDER])
    expect(await accessibleOrder(container, 1042, "mas@example.hu")).toBeNull()
    expect(await accessibleOrder(container, 9999, "vevo@example.hu")).toBeNull()
    expect(await accessibleOrder(container, 0, "vevo@example.hu")).toBeNull()
    expect(await accessibleOrder(container, 1.5, "vevo@example.hu")).toBeNull()
    expect(await accessibleOrder(container, 1042, "   ")).toBeNull()
  })

  it("an order with no address on file never opens", async () => {
    const { container } = fakeContainer([{ ...ORDER, email: null }])
    expect(await accessibleOrder(container, 1042, "vevo@example.hu")).toBeNull()
  })
})

describe("storePhoto", () => {
  it("stores under a server-chosen name in a per-order folder that is not the order id, and records the image for the order", async () => {
    const { container, files, images } = fakeContainer([ORDER])
    const stored = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff, 1]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    expect(stored.id).toBe("img_1")
    expect(files).toHaveLength(1)
    expect(files[0].filename).toMatch(/^problem-reports\/[0-9a-f]{16}\/[0-9a-f]{32}\.jpg$/)
    expect(files[0].filename).not.toContain("order_1")
    expect(files[0].filename.startsWith(photoFolderOf("order_1") + "/")).toBe(true)
    expect(files[0].mimeType).toBe("image/jpeg")
    expect(files[0].access).toBe("private")
    expect(Buffer.from(files[0].content, "base64")[0]).toBe(0xff)
    expect(images[0]).toMatchObject({ order_id: "order_1", report_id: null, mime_type: "image/jpeg", size_bytes: 4 })
  })

  it("two orders have two folders, and the same order always the same one", () => {
    expect(photoFolderOf("order_1")).toBe(photoFolderOf("order_1"))
    expect(photoFolderOf("order_1")).not.toBe(photoFolderOf("order_2"))
  })

  it("counts the uploads no report has taken", async () => {
    const { container } = fakeContainer([ORDER])
    await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), { ext: "jpg", mime: "image/jpeg" })
    await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), { ext: "jpg", mime: "image/jpeg" })
    expect(await unattachedPhotoCount(container, "order_1")).toBe(2)
    expect(await unattachedPhotoCount(container, "order_2")).toBe(0)
  })
})

describe("storePhotoWithinCap", () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff])
  const type = { ext: "jpg", mime: "image/jpeg" }

  it("keeps the first `cap` unsent uploads of an order and removes the one beyond, with its file", async () => {
    const parts = fakeContainer([ORDER])
    const { container, images, deletedFiles } = parts
    for (let i = 0; i < 3; i++) expect(await storePhotoWithinCap(container, "order_1", jpeg, type, 3)).not.toBeNull()
    expect(await storePhotoWithinCap(container, "order_1", jpeg, type, 3)).toBeNull()
    expect(images).toHaveLength(3)
    // the file that goes is the one the FILE module stored under its own key, not the image row's id
    const { files } = parts
    expect(deletedFiles).toEqual([files[files.length - 1].filename])
    expect(deletedFiles[0]).not.toMatch(/^img_/)
  })

  it("two uploads that both passed the early count cannot leave more than the cap", async () => {
    const { container, images } = fakeContainer([ORDER])
    for (let i = 0; i < 2; i++) await storePhoto(container, "order_1", jpeg, type)
    // both requests saw two of three places taken, and both store; the fixed order lets exactly one stay
    const results = await Promise.all([
      storePhotoWithinCap(container, "order_1", jpeg, type, 3),
      storePhotoWithinCap(container, "order_1", jpeg, type, 3),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(images).toHaveLength(3)
  })

  it("does not count the photos a report already took", async () => {
    const { container, images } = fakeContainer([ORDER])
    for (let i = 0; i < 3; i++) await storePhoto(container, "order_1", jpeg, type)
    for (const row of images) row.report_id = "rep_old"
    expect(await storePhotoWithinCap(container, "order_1", jpeg, type, 3)).not.toBeNull()
  })
})

describe("createReport", () => {
  const access = { id: "order_1", itemIds: ["item_1", "item_2"] }

  it("when another report takes a photo between the check and the claim, this report is not made and its other photos are given back", async () => {
    const { container, images, reports, hooks, created } = fakeContainer([ORDER])
    const jpg = Buffer.from([0xff, 0xd8, 0xff])
    const a = await storePhoto(container, "order_1", jpg, { ext: "jpg", mime: "image/jpeg" })
    const b = await storePhoto(container, "order_1", jpg, { ext: "jpg", mime: "image/jpeg" })
    // the rival report takes photo b in the gap
    hooks.beforeClaim = () => {
      images.find((row) => row.id === b.id)!.report_id = "rep_rival"
    }
    expect(await createReport(container, access, { ...input, photoIds: [a.id, b.id] })).toEqual({
      status: "bad_photos",
    })
    expect(reports).toHaveLength(0)
    // the report was never created: there was no moment in which the OS could have pulled it
    expect(created.count).toBe(0)
    // photo b stays with the rival, photo a is free again for another report
    expect(images.find((row) => row.id === b.id)!.report_id).toBe("rep_rival")
    expect(images.find((row) => row.id === a.id)!.report_id).toBeNull()
    hooks.beforeClaim = undefined
    expect((await createReport(container, access, { ...input, photoIds: [a.id] })).status).toBe("created")
  })

  it("a report that cannot be created gives the photos it had taken back, and the error is not swallowed", async () => {
    const { container, images, hooks } = fakeContainer([ORDER])
    const photo = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    hooks.failCreate = true
    await expect(createReport(container, access, { ...input, photoIds: [photo.id] })).rejects.toThrow("create failed")
    expect(images.find((row) => row.id === photo.id)!.report_id).toBeNull()
  })

  it("a report whose photos cannot be handed over is removed, and the photos are free again", async () => {
    const { container, images, reports, hooks } = fakeContainer([ORDER])
    const photo = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    hooks.beforeAttach = () => {
      throw new Error("attach failed")
    }
    await expect(createReport(container, access, { ...input, photoIds: [photo.id] })).rejects.toThrow("attach failed")
    expect(reports).toHaveLength(0)
    expect(images.find((row) => row.id === photo.id)!.report_id).toBeNull()
  })

  it("no photo ever sits under the temporary claim once the report is made", async () => {
    const { container, images } = fakeContainer([ORDER])
    const photo = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    const result = await createReport(container, access, { ...input, photoIds: [photo.id] })
    expect(result.status).toBe("created")
    expect(String(images.find((row) => row.id === photo.id)!.report_id)).not.toMatch(/^claim_/)
  })

  it("creates the report and links the order's own photos to it", async () => {
    const { container, images, reports } = fakeContainer([ORDER])
    const photo = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    const result = await createReport(container, access, {
      ...input,
      itemIds: ["item_1", "item_1", "item_2"],
      photoIds: [photo.id, photo.id],
    })
    expect(result).toMatchObject({ status: "created", createdAt: "2026-11-04T10:00:00.000Z" })
    expect(reports[0]).toMatchObject({
      order_id: "order_1",
      kind: "item_damaged",
      item_ids: ["item_1", "item_2"],
      status: "new",
    })
    expect(images[0].report_id).toBe(reports[0].id)
  })

  it("refuses an item that is not this order's line, and writes nothing", async () => {
    const { container, reports } = fakeContainer([ORDER, OTHER])
    expect(await createReport(container, access, { ...input, itemIds: ["item_9"] })).toEqual({ status: "bad_items" })
    expect(await createReport(container, access, { ...input, itemIds: [] })).toEqual({ status: "bad_items" })
    expect(reports).toHaveLength(0)
  })

  it("refuses another order's photo and a photo a report already took", async () => {
    const { container, reports } = fakeContainer([ORDER, OTHER])
    const foreign = await storePhoto(container, "order_2", Buffer.from([0xff, 0xd8, 0xff]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    expect(await createReport(container, access, { ...input, photoIds: [foreign.id] })).toEqual({
      status: "bad_photos",
    })
    const own = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    expect((await createReport(container, access, { ...input, photoIds: [own.id] })).status).toBe("created")
    expect(await createReport(container, access, { ...input, photoIds: [own.id] })).toEqual({ status: "bad_photos" })
    expect(await createReport(container, access, { ...input, photoIds: ["img_nem_letezik"] })).toEqual({
      status: "bad_photos",
    })
    expect(reports).toHaveLength(1)
  })

  it("refuses more than five photos", async () => {
    const { container, reports } = fakeContainer([ORDER])
    const ids: string[] = []
    for (let i = 0; i < 6; i++)
      ids.push(
        (await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), { ext: "jpg", mime: "image/jpeg" }))
          .id,
      )
    expect(await createReport(container, access, { ...input, photoIds: ids })).toEqual({ status: "bad_photos" })
    expect((await createReport(container, access, { ...input, photoIds: ids.slice(0, 5) })).status).toBe("created")
    expect(reports).toHaveLength(1)
  })
})

describe("createReport: the same problem twice", () => {
  const access = { id: "order_1", itemIds: ["item_1", "item_2", "item_3"], displayId: 1042, email: "a@b.hu", metadata: null }
  const SOON = new Date("2026-11-04T12:00:00Z")

  it("answers the case reference that stands and writes nothing new for the same kind and a shared line", async () => {
    const { container, reports } = fakeContainer([ORDER])
    const first = await createReport(container, access, { ...input, itemIds: ["item_1", "item_2"] }, SOON)
    expect(first.status).toBe("created")
    const again = await createReport(container, access, { ...input, itemIds: ["item_2", "item_3"] }, SOON)
    expect(again).toEqual({ status: "duplicate", id: reports[0].id })
    expect(reports).toHaveLength(1)
  })

  it("a different kind, or lines with nothing in common, is a new report", async () => {
    const { container, reports } = fakeContainer([ORDER])
    await createReport(container, access, { ...input, itemIds: ["item_1"] }, SOON)
    expect((await createReport(container, access, { ...input, kind: "item_missing", itemIds: ["item_1"] }, SOON)).status).toBe(
      "created",
    )
    expect((await createReport(container, access, { ...input, itemIds: ["item_2"] }, SOON)).status).toBe("created")
    expect(reports).toHaveLength(3)
  })

  it("a report the shop has not taken over keeps the problem reported, however old", async () => {
    const { container, reports } = fakeContainer([ORDER])
    await createReport(container, access, input, SOON)
    const weekLater = new Date("2026-11-11T12:00:00Z")
    expect(await createReport(container, access, input, weekLater)).toEqual({ status: "duplicate", id: reports[0].id })
  })

  it("a report the shop took over and that is older than a day does not block a new one", async () => {
    const { container, reports } = fakeContainer([ORDER])
    await createReport(container, access, input, SOON)
    await markPulled(container, reports[0].id, SOON)
    // within the window it still counts
    expect((await createReport(container, access, input, SOON)).status).toBe("duplicate")
    const weekLater = new Date("2026-11-11T12:00:00Z")
    expect((await createReport(container, access, input, weekLater)).status).toBe("created")
  })

  it("two sends that race past the check leave one report, and the other gets its reference", async () => {
    const { container, reports } = fakeContainer([ORDER])
    const results = await Promise.all([
      createReport(container, access, input, SOON),
      createReport(container, access, input, SOON),
    ])
    expect(results.filter((r) => r.status === "created")).toHaveLength(1)
    const duplicate = results.find((r) => r.status === "duplicate") as { status: "duplicate"; id: string }
    expect(duplicate.id).toBe(reports[0].id)
    expect(reports).toHaveLength(1)
  })

  it("a duplicate does not take the photos of its own send", async () => {
    const { container, images } = fakeContainer([ORDER])
    await createReport(container, access, input, SOON)
    const photo = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), { ext: "jpg", mime: "image/jpeg" })
    expect((await createReport(container, access, { ...input, photoIds: [photo.id] }, SOON)).status).toBe("duplicate")
    expect(images.find((row) => row.id === photo.id)!.report_id).toBeNull()
  })
})

describe("releaseStaleClaims (barracuda, #667 review)", () => {
  const NOW = new Date("2026-11-04T12:00:00.000Z")
  const rows = [
    // abandoned: claimed two hours ago and never attached
    { id: "img_old", order_id: "order_1", report_id: "claim_aaaa", updated_at: new Date("2026-11-04T10:00:00Z") },
    // live: claimed a minute ago (the request may still be running)
    { id: "img_new", order_id: "order_1", report_id: "claim_bbbb", updated_at: new Date("2026-11-04T11:59:00Z") },
    // attached to a real report, however old
    { id: "img_done", order_id: "order_1", report_id: "ordprb_01", updated_at: new Date("2026-11-01T10:00:00Z") },
    // an unsent upload
    { id: "img_free", order_id: "order_1", report_id: null, updated_at: new Date("2026-11-01T10:00:00Z") },
  ]

  it("frees only the claims older than the limit, and counts them", async () => {
    const { container, images } = fakeContainer([ORDER])
    images.push(...rows.map((row) => ({ ...row })))
    expect(await releaseStaleClaims(container, NOW)).toBe(1)
    const by = (id: string) => images.find((row) => row.id === id)!.report_id
    expect([by("img_old"), by("img_new"), by("img_done"), by("img_free")]).toEqual([
      null,
      "claim_bbbb",
      "ordprb_01",
      null,
    ])
  })

  it("the limit is an hour, and a claim exactly at it is not yet abandoned", async () => {
    expect(STALE_CLAIM_MS).toBe(60 * 60 * 1000)
    const { container, images } = fakeContainer([ORDER])
    images.push({ id: "edge", order_id: "order_1", report_id: "claim_c", updated_at: new Date(NOW.getTime() - STALE_CLAIM_MS) })
    expect(await releaseStaleClaims(container, NOW)).toBe(0)
  })

  it("nothing to free is zero, and a freed photo can go into a report again", async () => {
    const { container, images } = fakeContainer([ORDER])
    expect(await releaseStaleClaims(container, NOW)).toBe(0)
    images.push({ id: "img_old", order_id: "order_1", report_id: "claim_aaaa", updated_at: new Date("2026-11-04T10:00:00Z") })
    await releaseStaleClaims(container, NOW)
    const result = await createReport(container, { id: "order_1", itemIds: ["item_1"] }, { ...input, photoIds: ["img_old"] })
    expect(result.status).toBe("created")
  })
})

describe("the OS side", () => {
  it("lists the reports with their photos, the status filter applied", async () => {
    const { container } = fakeContainer([ORDER])
    const photo = await storePhoto(container, "order_1", Buffer.from([0xff, 0xd8, 0xff]), {
      ext: "jpg",
      mime: "image/jpeg",
    })
    await createReport(
      container,
      { id: "order_1", itemIds: ["item_1"] },
      { ...input, photoIds: [photo.id], phone: "+36 30 1" },
    )
    const list = await listReportsForOs(container, { status: "new", limit: 10 })
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      order_id: "order_1",
      kind: "item_damaged",
      item_ids: ["item_1"],
      phone: "+36 30 1",
      status: "new",
      pulled_at: null,
    })
    expect(list[0].photos).toHaveLength(1)
    expect(list[0].photos[0]).toMatchObject({ mime_type: "image/jpeg", size_bytes: 3 })
    expect(await listReportsForOs(container, { status: "pulled", limit: 10 })).toEqual([])
  })

  it("marks a report pulled once; a second call changes nothing; an unknown id is not_found", async () => {
    const { container, reports } = fakeContainer([ORDER])
    await createReport(container, { id: "order_1", itemIds: ["item_1"] }, input)
    const id = reports[0].id
    expect(await markPulled(container, id, new Date("2026-11-04T11:00:00Z"))).toBe("pulled")
    const firstPulledAt = reports[0].pulled_at
    expect(await markPulled(container, id, new Date("2026-11-04T12:00:00Z"))).toBe("pulled")
    expect(reports[0].pulled_at).toBe(firstPulledAt)
    expect(await markPulled(container, "rep_nincs", new Date())).toBe("not_found")
    expect(await listReportsForOs(container, { status: "new", limit: 10 })).toEqual([])
    expect(await listReportsForOs(container, { status: "pulled", limit: 10 })).toHaveLength(1)
  })
})
