import { sdk } from "@lib/config"

import { getAuthHeaders } from "./cookies"

/**
 * A BEJELENTKEZETT VEVO TORZSKARTYAJANAK LINKJEI (card cbbf69e9, 3. resz): a commerce backend `GET /store/customers/me/loyalty-wallet` utja (a backend az OS-tol kerdezi, a vevo azonosito a MUNKAMENETE).
 * NEM tarolhato gyorsitotarba (barracuda 73905): a link 180 napig a vevo nevehez es szamahoz ad hozzaferest, ezert `no-store`, vevonkent, es a hiba nem hiba a vevonek: "most nem elerheto".
 */
export type TorzskartyaAllapot =
  | { status: "card"; apple: string | null; google: string | null }
  | { status: "none" }
  | { status: "unavailable" }

/** Egy link, amit a bongeszo megnyit: csak teljes https cim (a backend is szur, ez a masodik zar). */
const link = (ertek: unknown): string | null =>
  typeof ertek === "string" && /^https:\/\/[^\s/]+\/\S*$/.test(ertek)
    ? ertek
    : null

export const retrieveTorzskartya = async (): Promise<TorzskartyaAllapot> => {
  const authHeaders = await getAuthHeaders()
  if (!("authorization" in authHeaders)) return { status: "none" }
  try {
    const v = await sdk.client.fetch<{
      status?: unknown
      apple?: unknown
      google?: unknown
    }>("/store/customers/me/loyalty-wallet", {
      method: "GET",
      headers: { ...authHeaders },
      cache: "no-store",
    })
    if (v.status === "none") return { status: "none" }
    if (v.status !== "card") return { status: "unavailable" }
    const apple = link(v.apple)
    const google = link(v.google)
    // kartya link nelkul is kartya (kikapcsolt wallet, card 50df4bfe): nem "nincs kartyad", hanem "most nem elerheto"
    return apple || google
      ? { status: "card", apple, google }
      : { status: "unavailable" }
  } catch {
    return { status: "unavailable" }
  }
}
