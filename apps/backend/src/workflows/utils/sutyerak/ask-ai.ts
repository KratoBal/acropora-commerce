import { createHash } from "node:crypto"

import type { Offer } from "./offers"
import type { ShopFacts } from "./shop-facts"

/**
 * THE AI SERVICE, ASKED FOR ONE ANSWER (acropora-ai-agent `POST /v1/chat`, the shop's mode). Nothing of the text stays there: the history goes with the request, and the
 * service stores rows without text. NOTHING OF THE TEXT IS LOGGED HERE EITHER: a failure is told by its status alone.
 */
export type AiConfig = { url: string; token: string }

export const sutyerakAiConfig = (env: NodeJS.ProcessEnv = process.env): AiConfig | null => {
  const url = env.ACROPORA_SUTYERAK_AI_URL?.trim().replace(/\/+$/, "") ?? ""
  const token = env.ACROPORA_SUTYERAK_AI_TOKEN?.trim() ?? ""
  return token && /^https?:\/\/[^/\s]+/.test(url) ? { url, token } : null
}

export type Question = {
  message: string
  history: { role: "user" | "assistant"; content: string; viewing?: string }[]
  /** The name of the open product, from our own database. */
  viewing?: string
  /** What stands on that product's page now: a price and a mark for each variant. */
  viewingOffers?: Offer[]
}

export type AiAnswer = {
  text: string
  /** The article numbers of the products the answer is about, one list per product. */
  products: string[][]
  /** The answer sends the customer to our colleagues: it names them, or a dose the AI may not say was replaced. */
  colleague: boolean
}

/** Under the storefront's and the window's own waiting, so the customer is told by us and not by a broken connection. The AI itself gives up after 40 seconds a call. */
export const AI_TIMEOUT_MS = 50_000

const answerOf = (body: unknown): AiAnswer | null => {
  const from = body as { answer?: unknown; products?: unknown; doseGuard?: unknown } | null
  if (typeof from?.answer !== "string" || !from.answer.trim()) return null
  const products = Array.isArray(from.products) ? (from.products as { skus?: unknown }[]) : []
  return {
    text: from.answer.trim(),
    products: products
      .map((product) => (Array.isArray(product?.skus) ? product.skus.filter((sku): sku is string => typeof sku === "string") : []))
      .filter((skus) => skus.length > 0),
    colleague: (typeof from.doseGuard === "string" && from.doseGuard !== "") || /koll[eé]g/i.test(from.answer),
  }
}

/** The answer, or null for every reason there is none: refused, late, unreachable, odd. */
export const askAi = async (
  { url, token }: AiConfig,
  asker: string,
  question: Question,
  facts: ShopFacts,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = AI_TIMEOUT_MS
): Promise<AiAnswer | null> => {
  const failed = (why: string) => {
    console.warn(`[sutyerak] no answer from the AI service: ${why}`)
    return null
  }
  try {
    const response = await fetchImpl(`${url}/v1/chat`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        // only for the AI's own per-minute limit: a hash, so the AI cannot tell a customer by it
        "x-client-key": `sutyerak-${createHash("sha256").update(asker).digest("hex").slice(0, 32)}`,
      },
      body: JSON.stringify({ ...question, shopFacts: facts }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return failed(`HTTP ${response.status}`)
    return answerOf(await response.json()) ?? failed("the answer has no text")
  } catch (error) {
    return failed(error instanceof Error ? error.name : "error")
  }
}
