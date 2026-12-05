import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { forStore, resolveContentPageService } from "../helpers"

/**
 * One content page by its handle (`/hu/tudastar/{handle}`, `/hu/{handle}`). An unpublished page answers the same 404 as an unknown one, so
 * the route does not tell which drafts exist.
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const [page] = await resolveContentPageService(req.scope).listContentPages(
    { handle: req.params.handle, is_published: true },
    { take: 1 }
  )
  if (!page)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Content page with handle ${req.params.handle} was not found`
    )
  res.json({ content_page: forStore(page) })
}
