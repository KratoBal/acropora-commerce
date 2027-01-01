// NINCS `server-only` IMPORT, mint a `megosztott-korlat.ts`-ben: csak "use server" fajl hivja, es a specek is betoltik.
import { sdk } from "@lib/config"
import { vevoiAjtoFejlec } from "@lib/util/vevoi-ajto-fejlec"

/**
 * A JELSZOS BELEPES ES A FIOK AZONOSITOJANAK LETREHOZASA, ALAIRT HIVASSAL. A `sdk.auth.login` es a `sdk.auth.register` nem fogad fejlecet,
 * ezert a ket hivas itt all, ugyanazokkal a valasz-agakkal (`@medusajs/js-sdk` 2.x, `auth/index.js`). A tokent a sdk nem orzi: a szerveren
 * nincs hova (`nostore`), a munkamenet a sajat sutinkben all.
 */
const UT = "/auth/customer/emailpass"

type BelepesValasz = {
  token?: string
  location?: string
  verification_required?: boolean
  mfa_challenge?: unknown
}

const kuld = <T>(ut: string, email: string, password: string): Promise<T> =>
  sdk.client.fetch<T>(ut, {
    method: "POST",
    body: { email, password },
    headers: vevoiAjtoFejlec(),
  })

/** A token; vagy egy objektum, ha a bolt meg egy lepest ker (ezt a kirakat nem ismeri). */
export async function jelszoBelepes(
  email: string,
  password: string,
): Promise<string | { location: string } | { tovabbi_lepes: true }> {
  const valasz = await kuld<BelepesValasz>(UT, email, password)
  if (valasz.location) return { location: valasz.location }
  if (!valasz.token) throw new Error("Unexpected authentication response")
  if (valasz.verification_required || valasz.mfa_challenge)
    return { tovabbi_lepes: true }
  return valasz.token
}

export async function identitasLetrehoz(
  email: string,
  password: string,
): Promise<void> {
  const valasz = await kuld<{ token?: string }>(
    `${UT}/register`,
    email,
    password,
  )
  if (!valasz.token) throw new Error("Unexpected registration response")
}
