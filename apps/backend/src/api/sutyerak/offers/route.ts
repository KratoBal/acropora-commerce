import { createHash, timingSafeEqual } from "node:crypto"

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { sutyerakAiConfig } from "../../../workflows/utils/sutyerak/ask-ai"
import { shopOffers } from "../../../workflows/utils/sutyerak/offers"
import type { PostSutyerakOffersType } from "./validators"

/**
 * POST /sutyerak/offers: what the shop asks for these article numbers now, and whether it takes an order (card 99a83bee). THE AI SERVICE ASKS IT while it answers a question
 * of the shop's chat, with the token this backend sent it with the question, so no second secret is needed. An article number the shop does not show is left out.
 *
 * Outside `/store`, because the AI has no publishable key. The data is what any visitor reads on the page; the token only keeps others from using it as a price list.
 */
export const POST = async (req: MedusaRequest<PostSutyerakOffersType>, res: MedusaResponse) => {
  res.setHeader("Cache-Control", "no-store")
  const token = sutyerakAiConfig()?.token
  if (!token || !same(req.headers.authorization ?? "", `Bearer ${token}`)) {
    res.status(401).json({ type: "unauthorized", message: "Unauthorized" })
    return
  }
  res.json({ offers: await shopOffers(req.scope, { sku: [...new Set(req.validatedBody.skus)] }) })
}

const same = (given: string, right: string): boolean => {
  const [a, b] = [given, right].map((text) => createHash("sha256").update(text).digest())
  return timingSafeEqual(a!, b!)
}
