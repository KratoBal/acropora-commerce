import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { GIFT_CARD_MODULE } from "../../../modules/gift-card"
import type GiftCardModuleService from "../../../modules/gift-card/service"
import { sendStorefrontRevalidate, storefrontRevalidateConfig } from "../../../workflows/utils/storefront-revalidate"
import type { AdminPutGiftCardDesignsType } from "./validators"

export const GIFT_CARD_DESIGN_FIELDS = ["slug", "name_hu", "name_en", "image_url", "sort", "active"] as const

const designs = (scope: MedusaRequest["scope"]) => scope.resolve<GiftCardModuleService>(GIFT_CARD_MODULE)

/** Every design, the inactive ones too (card fc2b3d19, S3): the OS's editor shows what a bought card may still name. */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const list = await designs(req.scope).listGiftCardDesigns({}, { select: [...GIFT_CARD_DESIGN_FIELDS], order: { sort: "ASC" } })
  res.json({ designs: list })
}

/** The whole list of active designs, in the page's order; one left out becomes inactive (S3). */
export const PUT = async (req: MedusaRequest<AdminPutGiftCardDesignsType>, res: MedusaResponse) => {
  const service = designs(req.scope)
  await service.replaceGiftCardDesigns(
    req.validatedBody.designs.map((d) => ({ slug: d.slug, name_hu: d.name_hu, name_en: d.name_en, image_url: d.image_url }))
  )
  // the storefront keeps the designs in its cache (tag `gift-card-designs`); a failed call is logged, never thrown
  const config = storefrontRevalidateConfig(process.env)
  if (config)
    await sendStorefrontRevalidate(
      config,
      req.scope.resolve(ContainerRegistrationKeys.LOGGER),
      fetch,
      ["gift-card-designs"],
      "gift-card-designs"
    )
  const list = await service.listGiftCardDesigns({}, { select: [...GIFT_CARD_DESIGN_FIELDS], order: { sort: "ASC" } })
  res.json({ designs: list })
}
