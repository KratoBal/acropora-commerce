import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { forStoreList, resolveContentPageService } from "./helpers"

/**
 * The published content pages WITHOUT their bodies: the Tudástár list (`?kind=ARTICLE`, newest first) and the sitemap's list. No `take`, on
 * purpose, as for the brands and the landing pages: the module service does not page by default, and a `take` would add a silent cut-off.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const kind = typeof req.query.kind === "string" ? req.query.kind : undefined
  const pages = await resolveContentPageService(req.scope).listContentPages(
    { is_published: true, ...(kind ? { kind } : {}) },
    { order: { handle: "ASC" } }
  )
  const items = pages.map(forStoreList)
  // newest first, the undated last, a stable order inside a date (the handle, already ascending)
  items.sort((a, b) => {
    const ta = a.published_at ? new Date(a.published_at).getTime() : -Infinity
    const tb = b.published_at ? new Date(b.published_at).getTime() : -Infinity
    return tb - ta
  })
  res.json({ content_pages: items })
}
