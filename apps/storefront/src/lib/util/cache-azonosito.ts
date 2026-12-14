/**
 * A `_medusa_cache_id` SUTI: KINEK KELL (FE-7 3. resz).
 *
 * A suti a latogato SAJAT gyorsitotar-cimkeit adja (`carts-<id>`,
 * `customers-<id>`): a kosar- es fiok-muveletek ezeket uritik. Eddig a
 * middleware MINDEN suti nelkuli valaszra rarakta, a publikus lapokra is, es
 * egy `Set-Cookie`-t hordozo valaszt egy CDN nem tarol (merve 2026-10-07 a
 * helyi epitesen: mind a tiz laptipus `Set-Cookie`-val ment ki).
 *
 * Most csak annak jar, akinek van mit uritenie: akinek kosara vagy belepese
 * van. Az uj kosar es az uj belepes a sajat muveleteben kapja meg
 * (`setCartId`, `setAuthToken`), a middleware pedig potolja annak, akinek a
 * kosara vagy a belepese megvan, de a 24 oras cache-suti lejart.
 */
export const CACHE_AZONOSITO_SUTI = "_medusa_cache_id"
export const CACHE_AZONOSITO_ELETTARTAM_MP = 60 * 60 * 24

/**
 * A SUTI ATTRIBUTUMAI (barracuda eles elotti listaja, 2.3, 2026-12-14): eddig attributum nelkul keszult (se httpOnly, se secure, se sameSite), a tobbi suti pedig mind rendelkezett vele.
 * Nem hitelesitesi token, de a gyorsitotar szetvalasztasat viszi, ezert ugyanazt kapja, mint a tobbi: `httpOnly` (kliens-kod NEM olvassa: a szerver `cookies()`-bol es a middleware-bol
 * jon, a `document.cookie`-t csak a sutihozzajarulas hasznalja), `sameSite: lax` (a Stripe-rol es a levelekbol erkezo vevo is megkapja), `secure` eleseben (a `NODE_ENV` dont, mint a tobbinel).
 * A ket hely (a middleware es a szerver-muvelet) EBBOL veszi, hogy ne csusszon szet.
 */
export const cacheAzonositoSutiBeallitas = (
  env: { NODE_ENV?: string } = process.env,
) => ({
  maxAge: CACHE_AZONOSITO_ELETTARTAM_MP,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: env.NODE_ENV === "production",
})

const ALLAPOT_SUTIK = ["_medusa_cart_id", "_medusa_jwt"]

export function cacheAzonositoKell(sutik: {
  has: (nev: string) => boolean
}): boolean {
  if (sutik.has(CACHE_AZONOSITO_SUTI)) return false
  return ALLAPOT_SUTIK.some((nev) => sutik.has(nev))
}
