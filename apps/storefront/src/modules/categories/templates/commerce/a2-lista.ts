import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"

import type { ListaLapProps } from "./lista-lap"

/**
 * THE A v2 LOOK OF THE LIST PAGES, BEHIND THE SWITCH (barracuda 71741, acrobot 71744): the one place that decides whether a list page (category, all products, brand, collection, selection) takes the A v2 look. `ACROPORA_A2_AKTIV=true`
 * is read at run time, like the product page reads it; without it the page gets `undefined` and is exactly the old one. The A card needs the page's country and the vevoi translator, which are handed over together.
 */
export async function a2Lista(
  countryCode: string,
): Promise<ListaLapProps["a2"]> {
  if (!a2Aktiv(process.env)) return undefined
  return { countryCode, t: await vevoiForditas(localeOf(countryCode)) }
}
