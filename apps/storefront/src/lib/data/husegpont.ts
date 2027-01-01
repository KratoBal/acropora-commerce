"use server"

import { updateTag } from "next/cache"

import { BOLT_CIME, BOLT_KULCS } from "@lib/config"
import type { Key } from "@lib/i18n/dictionary"
import { boltKeres } from "@lib/util/bolt-keres"
import type { PontAllapot } from "@lib/util/husegpont"

import { getAuthHeaders, getCacheTag, getCartId } from "./cookies"

/**
 * THE CUSTOMER'S LOYALTY POINTS AND THIS CART (t-20261231-pontbevaltas-kirakat), over the shop's own routes. The points leave the ledger only
 * when the order is placed; until then they can be taken off any time. Nothing here throws, and nothing is cached.
 */
const keres = async <T>(
  ut: string,
  method: "GET" | "POST" | "DELETE",
  body?: unknown,
) =>
  boltKeres<T>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut,
    method,
    headers: { ...(await getAuthHeaders()) },
    ...(body === undefined ? {} : { body }),
  })

const belepve = async () => "authorization" in (await getAuthHeaders())

/** `null`: nothing to show (a guest, no cart, or the redemption is switched off); "hiba": the shop could not be asked. */
export async function pontAllapot(): Promise<PontAllapot | "hiba" | null> {
  const cartId = await getCartId()
  if (!cartId || !(await belepve())) return null
  const v = await keres<{ loyalty?: PontAllapot }>(
    `/store/carts/${cartId}/loyalty-points`,
    "GET",
  )
  if (v.ok) return v.adat?.loyalty ?? "hiba"
  // 409 switched off, 401 the sign-in ended, 404 the cart is not this customer's: the points have no row, and that is not a fault
  return [401, 404, 409].includes(v.allapot ?? 0) ? null : "hiba"
}

/**
 * WHETHER A GUEST IS TOLD ABOUT THE POINTS: the shop says "switched off" (409) before it looks at who asks, so a guest's 401 means the
 * redemption is on. No answer, or anything else: not told.
 */
export async function pontVendegnek(): Promise<boolean> {
  const cartId = await getCartId()
  if (!cartId) return false
  const v = await boltKeres({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: `/store/carts/${cartId}/loyalty-points`,
    method: "GET",
  })
  return !v.ok && v.allapot === 401
}

export type PontEredmeny = { ok: true } | { ok: false; kod: Key }

const HIBAK: Record<string, Key> = {
  loyalty_mixed_cart: "loyaltyPoints.mixedCart",
  loyalty_with_gift_card: "loyaltyPoints.withGiftCard",
}

const valtoztat = async (
  method: "POST" | "DELETE",
  body?: unknown,
): Promise<PontEredmeny> => {
  const cartId = await getCartId()
  if (!cartId) return { ok: false, kod: "cartPage.giftCardNoCart" }
  const v = await keres(`/store/carts/${cartId}/loyalty-points`, method, body)
  // also after a refusal: the page was showing something the shop no longer allows
  updateTag(await getCacheTag("carts"))
  if (v.ok) return { ok: true }
  console.error(
    "A hűségpont kezelése nem sikerült:",
    v.allapot ?? "(nincs állapotkód)",
    v.kod ?? "(nincs kód)",
  )
  return {
    ok: false,
    kod:
      // the sign-in ended while the page was open: Medusa answers before our route does, with a status and no code
      v.allapot === 401
        ? "loyaltyPoints.signInAgain"
        : (HIBAK[v.kod ?? ""] ??
          (method === "DELETE"
            ? "loyaltyPoints.removeFailed"
            : "loyaltyPoints.failed")),
  }
}

/** No number: as many as the cart takes. */
export async function pontBevalt(points?: number): Promise<PontEredmeny> {
  return valtoztat("POST", points === undefined ? {} : { points })
}

export async function pontLevesz(): Promise<PontEredmeny> {
  return valtoztat("DELETE")
}

/** The signed-in customer's balance and the web redemption's limits, for the account page; "hiba" when it cannot be read. */
export type PontEgyenleg = {
  balance: number
  redemption: {
    enabled: boolean
    min_points: number
    min_order: number
    point_value: number
  }
}

export async function pontEgyenleg(): Promise<PontEgyenleg | "hiba" | null> {
  if (!(await belepve())) return null
  const v = await keres<PontEgyenleg>("/store/customers/me/loyalty", "GET")
  return v.ok && v.adat?.redemption ? v.adat : "hiba"
}
