import { ExecArgs } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"

import { CONTENT_PAGE_MODULE } from "../modules/content-page"
import { IMPORT_ROWS } from "../modules/content-page/import/data"
import { imageSetFor } from "../modules/content-page/import/image-set"
import {
  importAction,
  planImport,
  unpublishTargets,
} from "../modules/content-page/import/plan"
import type ContentPageModuleService from "../modules/content-page/service"
import { inputArgument } from "../workflows/utils/order-payment/refund-measure"

/**
 * LOADS THE OLD SHOP'S BLOG AND COMPANY PAGES into the content page module (d99794b8, slice 2). It writes through the module service of the
 * Medusa it runs in, never to the old shop. The test backend and the production backend each have their own uploaded images
 * (`import/image-set.ts`, picked by `MEDUSA_FILE_BACKEND_URL`); a production run needs the owner's word.
 *
 *   medusa exec ./src/scripts/import-content-pages.js <base64 of the JSON below>      (a bare word: the Medusa CLI refuses `--input`)
 *
 *   {"mode":"plan"}                                   what each row would do (create, update, unchanged), read only; the default mode
 *   {"mode":"apply","confirm_rows":24}                writes; `confirm_rows` must equal the number of rows the plan would write
 *
 * Idempotent: a row is found by its old address (`source_key`), so a second run updates the same records and creates nothing. The data
 * (`modules/content-page/import/data.ts`) is committed and generated; the image maps are the upload mappings of the two backends. Prints counts,
 * handles and statuses only, never a body. Every output line starts with `IMPORT-RESULT`.
 */
const out = (section: string, value: unknown) => {
  console.log(`IMPORT-RESULT ${section} ${JSON.stringify(value)}`)
}

type Input = {
  mode: "plan" | "apply" | "unpublish"
  confirm_rows: number | null
}

const decode = (args: readonly string[]): Input => {
  const raw = inputArgument(args)
  if (!raw) return { mode: "plan", confirm_rows: null }
  let json: unknown
  try {
    json = JSON.parse(Buffer.from(raw, "base64").toString("utf8"))
  } catch {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "the input is not base64 of valid JSON"
    )
  }
  if (!json || typeof json !== "object" || Array.isArray(json))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "the input must be a JSON object"
    )
  const { mode = "plan", confirm_rows = null } = json as Record<string, unknown>
  if (mode !== "plan" && mode !== "apply" && mode !== "unpublish")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "mode is plan, apply or unpublish"
    )
  if (
    confirm_rows !== null &&
    (typeof confirm_rows !== "number" || !Number.isInteger(confirm_rows))
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "confirm_rows is a whole number"
    )
  return { mode, confirm_rows }
}

export default async function importContentPages({
  container,
  args,
}: ExecArgs) {
  const input = decode(args ?? [])
  const service: ContentPageModuleService =
    container.resolve(CONTENT_PAGE_MODULE)
  const images = imageSetFor(process.env.MEDUSA_FILE_BACKEND_URL)
  const plans = planImport(IMPORT_ROWS, images.map, images.dimensions)

  const existing = await service.listContentPages(
    { source_key: plans.map((p) => p.source_key) },
    { take: plans.length + 50 }
  )
  const bySource = new Map(existing.map((page) => [page.source_key, page]))
  // a handle held by ANOTHER record would break the unique index half way through the run: found here, before any write
  const handleOwners = await service.listContentPages(
    { handle: plans.map((p) => p.handle) },
    { take: plans.length + 50 }
  )
  const taken = handleOwners.filter((page) => {
    const mine = plans.find((p) => p.handle === page.handle)
    return mine && mine.source_key !== page.source_key
  })
  if (taken.length)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `handles held by another record: ${taken.map((p) => p.handle).join(", ")}`
    )

  const rows = plans.map((plan) => {
    const page = bySource.get(plan.source_key)
    return {
      source_key: plan.source_key,
      handle: plan.handle,
      action: importAction(page, plan.input),
      body_chars: plan.input.body_html.length,
      images_kept: plan.images_kept,
      images_dropped: plan.images_dropped,
      cover: plan.cover,
    }
  })
  const writes = rows.filter((row) => row.action !== "unchanged").length
  const toUnpublish = unpublishTargets(
    existing,
    plans.map((p) => p.source_key)
  )
  out("plan", {
    rows: rows.length,
    writes,
    published_now: toUnpublish.length,
    image_map_size: Object.keys(images.map).length,
  })
  for (const row of rows) out("row", row)

  if (input.mode === "plan") return

  // THE WAY BACK: hide the pages of this import, nothing else, and nothing is deleted. `apply` publishes the same records again.
  if (input.mode === "unpublish") {
    if (input.confirm_rows !== toUnpublish.length)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `unpublish needs confirm_rows equal to the ${toUnpublish.length} pages that are published now; got ${input.confirm_rows}`
      )
    if (toUnpublish.length)
      await service.updateContentPages(
        toUnpublish.map((id) => ({ id, is_published: false }))
      )
    out("unpublished", { rows: toUnpublish.length })
    return
  }

  if (input.confirm_rows !== writes)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `apply needs confirm_rows equal to the ${writes} rows the plan would write; got ${input.confirm_rows}`
    )

  let created = 0
  let updated = 0
  for (const plan of plans) {
    const row = rows.find((r) => r.source_key === plan.source_key)
    if (row?.action === "unchanged") continue
    const { created: wasCreated } = await service.upsertContentPageBySource(
      plan.source_key,
      plan.input
    )
    if (wasCreated) created++
    else updated++
  }
  out("applied", { created, updated })
}
