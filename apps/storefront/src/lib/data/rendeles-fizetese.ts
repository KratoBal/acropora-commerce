"use server"

import { BOLT_CIME, BOLT_KULCS, sdk } from "@lib/config"
import { boltKeres } from "@lib/util/bolt-keres"
import { hibaAllapota } from "@lib/util/kedvezmeny-uzenet"
import {
  type LinkHiba,
  type LinkOsszegzes,
  linkHibaUzenet,
} from "@lib/util/rendeles-fizetese"

/** A link osszegzese; null, ha a token nem a mienk (404). Gyorsitotar nelkul: az allapot percre valtozhat. */
export async function linkOsszegzes(
  token: string,
): Promise<LinkOsszegzes | null> {
  try {
    return await sdk.client.fetch<LinkOsszegzes>(
      `/store/order-payment/${encodeURIComponent(token)}`,
      {
        method: "GET",
        cache: "no-store",
      },
    )
  } catch (hiba) {
    if (hibaAllapota(hiba) === 404) return null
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
