"use server"

import { BOLT_CIME, BOLT_KULCS, sdk } from "@lib/config"
import { boltKeres } from "@lib/util/bolt-keres"
import { hibaAllapota } from "@lib/util/kedvezmeny-uzenet"
import {
  LINK_TUL_SOK,
  type LinkHiba,
  type LinkOsszegzes,
  linkHibaUzenet,
} from "@lib/util/rendeles-fizetese"

/**
 * A link osszegzese; null, ha a token nem a mienk (404); `LINK_TUL_SOK`, ha a hatter a probalkozas-korlat miatt 429-et ad (B56): a
 * vevo erre a sajat mondatat kapja, nem altalanos hibat. Gyorsitotar nelkul: az allapot percre valtozhat.
 */
export async function linkOsszegzes(
  token: string,
): Promise<LinkOsszegzes | typeof LINK_TUL_SOK | null> {
  try {
    return await sdk.client.fetch<LinkOsszegzes>(
      `/store/order-payment/${encodeURIComponent(token)}`,
      {
        method: "GET",
        cache: "no-store",
      },
    )
  } catch (hiba) {
    const allapot = hibaAllapota(hiba)
    if (allapot === 404) return null
    if (allapot === 429) return LINK_TUL_SOK
    throw hiba
  }
}

/** A kozos resz: a hibakodot a torzsbol olvassuk (`boltKeres`), mert az SDK a `code` mezot nem viszi a kirakatig. */
const linkKeres = <T>(token: string, resz: "session" | "complete") =>
  boltKeres<T>({
    boltCime: BOLT_CIME,
    kulcs: BOLT_KULCS,
    ut: `/store/order-payment/${encodeURIComponent(token)}/${resz}`,
    method: "POST",
    body: {},
  })

/** A kartya megerositesehez kello titok: a hatter most kesziti a PaymentIntentet. */
export async function inditsLinkFizetest(
  token: string,
): Promise<{ ok: true; titok: string } | ({ ok: false } & LinkHiba)> {
  const valasz = await linkKeres<{ client_secret?: string | null }>(
    token,
    "session",
  )
  if (!valasz.ok) {
    console.error(
      "A linkes fizetés indítása nem sikerült:",
      valasz.allapot ?? "(nincs állapotkód)",
      valasz.kod ?? "(nincs kód)",
    )
    return { ok: false, ...linkHibaUzenet(valasz.allapot, valasz.kod) }
  }
  return valasz.adat?.client_secret
    ? { ok: true, titok: valasz.adat.client_secret }
    : { ok: false, ...linkHibaUzenet(undefined) }
}

/** A megerosites utan: a hatter levonja, es fizetettnek jeloli a rendelest. Ujrahivhato. */
export async function fejezdBeLinkFizetest(
  token: string,
): Promise<{ ok: true } | ({ ok: false } & LinkHiba)> {
  const valasz = await linkKeres(token, "complete")
  if (!valasz.ok) {
    console.error(
      "A linkes fizetés befejezése nem sikerült:",
      valasz.allapot ?? "(nincs állapotkód)",
      valasz.kod ?? "(nincs kód)",
    )
    return { ok: false, ...linkHibaUzenet(valasz.allapot, valasz.kod) }
  }
  return { ok: true }
}
