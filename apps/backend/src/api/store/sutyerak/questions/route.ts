import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../../../modules/commerce-settings"
import { askAi, type Question } from "../../../../workflows/utils/sutyerak/ask-ai"
import { saveTurn, type Pg } from "../../../../workflows/utils/sutyerak/conversations"
import { mayAsk } from "../../../../workflows/utils/sutyerak/limits"
import { type Offer, shopOffers } from "../../../../workflows/utils/sutyerak/offers"
import { sutyerakLimits, sutyerakWhenOn } from "../../../../workflows/utils/sutyerak/settings"
import { shopFacts } from "../../../../workflows/utils/sutyerak/shop-facts"
import { SUTYERAK_HEADER, verifiedVisitor } from "../../../../workflows/utils/sutyerak/storefront-signature"
import { resolveShippingOptionRoleBindings } from "../../../../workflows/utils/shipping-option-roles"
import type { StorePostSutyerakQuestionType } from "./validators"

/**
 * POST /store/sutyerak/questions: one question of the shop's chat (card 99a83bee). Called by the storefront's server only (`storefront-signature.ts`).
 *
 * THE ANSWER IS A 200 WITH A `status`, like the tax lookup's: `answer`, `limit` (whose limit is through), `unavailable` (no answer; the question does not count),
 * `off`. A request the storefront did not sign is a 403. NOTHING A GUEST WROTE IS STORED, and nothing anybody wrote is logged. A signed-in customer's
 * answered question is kept for them (`conversations.ts`), and `conversation` in the answer says where.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<StorePostSutyerakQuestionType>,
  res: MedusaResponse
) => {
  res.setHeader("Cache-Control", "no-store")
  const visitor = verifiedVisitor(req.headers[SUTYERAK_HEADER])
  if (!visitor) {
    res.status(403).json({ type: "not_allowed", code: "sutyerak_unsigned", message: "The request is not signed by the storefront" })
    return
  }
  const ai = await sutyerakWhenOn(req.scope)
  if (!ai) {
    res.json({ status: "off" })
    return
  }

  const customerId = req.auth_context?.actor_id || undefined
  const asked = await mayAsk(visitor, customerId, await sutyerakLimits(req.scope))
  if (!asked.allowed) {
    res.json({ status: "limit", who: asked.who })
    return
  }

  const facts = await shopFacts(
    req.scope.resolve(COMMERCE_SETTINGS_MODULE),
    new Set(resolveShippingOptionRoleBindings().map((binding) => binding.role))
  )
  const answer = await askAi(ai, customerId ?? visitor.visitor, await withNames(req), facts)
  if (!answer) {
    await asked.giveBack()
    res.json({ status: "unavailable" })
    return
  }
  const [handles, conversation] = await Promise.all([
    handlesOf(req, answer.products),
    customerId ? keep(req, customerId, answer.text) : null,
  ])
  res.json({
    status: "answer",
    answer: answer.text,
    colleague: answer.colleague,
    left: asked.left,
    product_handles: handles,
    conversation,
  })
}

/** The answer goes out when it cannot be kept, too: it is already paid for. */
const keep = async (req: AuthenticatedMedusaRequest<StorePostSutyerakQuestionType>, customerId: string, answer: string): Promise<string | null> => {
  try {
    const pg = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as unknown as Pg
    return await saveTurn(pg, customerId, req.validatedBody.conversation, { question: req.validatedBody.message, answer })
  } catch (error) {
    // a database error carries the statement's bindings, the customer's words among them: its name only
    console.warn(`[sutyerak] the conversation could not be kept: ${error instanceof Error ? error.name : "error"}`)
    return null
  }
}

/** The AI's limit for one name (`viewing` in its chat request). */
const NAME_MAX = 300

/**
 * THE OPEN PRODUCT BY THE NAME, THE PRICE AND THE MARK WE KNOW, not by a text of the browser: the AI puts the name among the model's instructions. A handle we do not show, or a database that
 * does not answer, leaves the product out; the question goes on without it.
 */
const withNames = async (req: AuthenticatedMedusaRequest<StorePostSutyerakQuestionType>): Promise<Question> => {
  const { message, history, viewing } = req.validatedBody
  const nameOf = await namesOf(req, [...new Set([viewing, ...history.map((turn) => turn.viewing)].filter((handle) => handle !== undefined))])
  const named = (handle: string | undefined) => {
    const name = handle && nameOf.get(handle)
    return name ? { viewing: name } : {}
  }
  const open = named(viewing)
  const offers = viewing && open.viewing ? await offersOf(req, viewing) : []
  return {
    message,
    history: history.map(({ role, content, viewing }) => ({ role, content, ...named(viewing) })),
    ...open,
    ...(offers.length > 0 ? { viewingOffers: offers } : {}),
  }
}

/** The AI's limit for the variants of the open product. */
const OFFERS_MAX = 20

/** The price and the mark on the open page. The question goes on without them when they cannot be read: the AI then says that it does not see them. */
const offersOf = async (req: AuthenticatedMedusaRequest, handle: string): Promise<Offer[]> => {
  try {
    return (await shopOffers(req.scope, { product: { handle } })).slice(0, OFFERS_MAX)
  } catch (error) {
    console.warn(`[sutyerak] the open product's price could not be read: ${error instanceof Error ? error.name : "error"}`)
    return []
  }
}

const namesOf = async (req: AuthenticatedMedusaRequest, handles: string[]): Promise<Map<string, string>> => {
  if (handles.length === 0) return new Map()
  try {
    const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product",
      filters: { handle: handles, status: "published" },
      fields: ["handle", "title"],
    })
    return new Map((data as { handle: string; title: string }[]).map(({ handle, title }) => [handle, title.trim().slice(0, NAME_MAX)]))
  } catch (error) {
    console.warn(`[sutyerak] the open product could not be read: ${error instanceof Error ? error.name : "error"}`)
    return new Map()
  }
}

/** The shop's product pages for the AI's article numbers, in the answer's order. The answer goes without cards when they cannot be read: it is already paid for. */
const handlesOf = async (req: AuthenticatedMedusaRequest, products: string[][]): Promise<string[]> => {
  if (products.length === 0) return []
  try {
    const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "product_variant",
      filters: { sku: products.flat() },
      fields: ["sku", "product.handle", "product.status"],
    })
    const handleOf = new Map(
      (data as { sku?: string | null; product?: { handle?: string | null; status?: string } | null }[]).flatMap(({ sku, product }) =>
        sku && product?.handle && product.status === "published" ? [[sku, product.handle] as const] : []
      )
    )
    const handles = products.map((skus) => skus.map((sku) => handleOf.get(sku)).find(Boolean))
    return [...new Set(handles.filter((handle): handle is string => handle !== undefined))].slice(0, 3)
  } catch (error) {
    console.warn(`[sutyerak] the products of the answer could not be read: ${error instanceof Error ? error.name : "error"}`)
    return []
  }
}
