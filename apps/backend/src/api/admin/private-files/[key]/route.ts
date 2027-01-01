import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { PRIVATE_KEY } from "../../../../modules/shop-files/service"

/**
 * GET /admin/private-files/:key: an export (orders, customers, stock) for the member of staff who asked for it. The address stands in the admin's
 * notification (`modules/shop-files/service.ts`); the sign-in is Medusa's own, on everything under `/admin`.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const key = req.params.key ?? ""
  const file = PRIVATE_KEY.test(key)
    ? await req.scope
        .resolve(Modules.FILE)
        .getAsBuffer(key)
        .catch((error: NodeJS.ErrnoException) => {
          if (error?.code === "ENOENT") return null
          throw error
        })
    : null
  if (!file)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Ez a fájl már nincs meg: az exportok egy hétig és a következő telepítésig élnek. Kérj újat.")
  res.setHeader("Content-Type", key.endsWith(".csv") ? "text/csv; charset=utf-8" : "application/octet-stream")
  // always a download, never a page of this host
  res.setHeader("Content-Disposition", `attachment; filename="${key.replace(/^private-(\d+-)*/, "").replace(/[^\w.-]/g, "_")}"`)
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Cache-Control", "no-store")
  res.status(200).send(file)
}
