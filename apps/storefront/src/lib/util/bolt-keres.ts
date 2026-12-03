/**
 * A WEBSHOP HIBAKODJA A KIRAKATIG (t-20261203-backend-4xx-kod). A `@medusajs/js-sdk` a hibas valasz torzsebol CSAK az uzenetet es az
 * allapotkodot viszi a kirakatig (`FetchError`), a torzs `code` mezoje elvesz. A webshop 4xx valaszai viszont kodot adnak
 * (`gift_card_mixed_cart`, `payment_link_expired`, ...), hogy a kirakat a vevo nyelven, a SZOTARBOL valassza a mondatot: a magyar
 * `message` nem jut a vevo ele (az angol boltban magyar mondat allna). Ez a hivas ezert a torzset maga olvassa.
 *
 * AMIT ADJA: siker eseten a valasz torzse; hiba eseten az allapotkod (ha volt valasz) es a `code` (ha a torzs adott), a
 * `message` NEM: az belso naplo-szoveg, nem vevonek valo (a hivo naplozhatja). Nem dob: a szerver-muvelet ertekkel ter vissza (#371).
 *
 * A KERES ALAKJA az SDK-e (`x-publishable-api-key`, JSON torzs): a hivo a hitelesito fejleceket (`getAuthHeaders`) adja at.
 */
export type BoltValasz<T> =
  | { ok: true; adat: T }
  | { ok: false; allapot?: number; kod?: string; uzenet?: string }

export async function boltKeres<T = unknown>(
  keres: {
    boltCime: string
    kulcs?: string
    ut: string
    method: "GET" | "POST" | "DELETE"
    headers?: Record<string, string>
    body?: unknown
  },
  fetchImpl: typeof fetch = fetch,
): Promise<BoltValasz<T>> {
  let valasz: Response
  try {
    valasz = await fetchImpl(`${keres.boltCime}${keres.ut}`, {
      method: keres.method,
      headers: {
        Accept: "application/json",
        ...(keres.kulcs ? { "x-publishable-api-key": keres.kulcs } : {}),
        ...(keres.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...keres.headers,
      },
      ...(keres.body !== undefined ? { body: JSON.stringify(keres.body) } : {}),
      cache: "no-store",
    })
  } catch {
    // nincs valasz (halozati hiba): se allapotkod, se kod
    return { ok: false }
  }
  const torzs = (await valasz.json().catch(() => null)) as {
    code?: unknown
    message?: unknown
  } | null
  if (valasz.ok) return { ok: true, adat: torzs as T }
  return {
    ok: false,
    allapot: valasz.status,
    ...(typeof torzs?.code === "string" && torzs.code.trim()
      ? { kod: torzs.code.trim() }
      : {}),
    ...(typeof torzs?.message === "string" ? { uzenet: torzs.message } : {}),
  }
}
