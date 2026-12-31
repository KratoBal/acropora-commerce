import { createHmac } from "node:crypto"

/**
 * A KIRAKAT SZERVERENEK ALAIRASA, csak szerveren: a hatter ebbol tudja, hogy a keres a kirakat szerverebol jon (a publikalhato kulcs
 * nyilvanos), ahol a latogatonkenti korlat all. Masodperc es alairas, a kozos titokbol (`STOREFRONT_REVALIDATE_SECRET`), utankent sajat
 * cimkevel. A masik oldal: `apps/backend/src/api/storefront-call.ts`; a ket app nem importalhatja egymast, a ket spec ugyanazt a
 * rogzitett erteket tartja. Titok nelkul (helyi futas) `null`.
 */
export function kirakatAlairas(
  cimke: string,
  env: NodeJS.ProcessEnv = process.env,
  most: number = Date.now(),
): string | null {
  const titok = env.STOREFRONT_REVALIDATE_SECRET?.trim()
  if (!titok) return null
  const mp = String(Math.floor(most / 1000))
  const kulcs = createHmac("sha256", titok).update(cimke).digest("hex")
  return `${mp}.${createHmac("sha256", kulcs).update(mp).digest("hex")}`
}
