import { createHmac } from "node:crypto"

/**
 * A FELIRATKOZASOK FEJLECE, csak szerveren: a hatter ezzel tudja, hogy a keres a kirakat szerverebol jon, ahol a latogatonkenti korlat all
 * (a publikalhato kulcs nyilvanos). Masodperc es alairas, a kozos titokbol (`STOREFRONT_REVALIDATE_SECRET`), sajat cimkevel. A masik oldal:
 * `apps/backend/src/api/store/newsletter-subscriptions/sign-up-gate.ts`; a ket app nem importalhatja egymast, a ket spec ugyanazt a
 * rogzitett erteket tartja. Titok nelkul (helyi futas) nincs fejlec, es a hatter sem ker.
 */
export const FELIRATKOZAS_FEJLEC = "x-acropora-sign-up"

export function feliratkozasFejlec(
  env: NodeJS.ProcessEnv = process.env,
  most: number = Date.now(),
): Record<string, string> {
  const titok = env.STOREFRONT_REVALIDATE_SECRET?.trim()
  if (!titok) return {}
  const mp = String(Math.floor(most / 1000))
  const kulcs = createHmac("sha256", titok)
    .update("domain:acropora-sign-up:v1")
    .digest("hex")
  return {
    [FELIRATKOZAS_FEJLEC]: `${mp}.${createHmac("sha256", kulcs).update(mp).digest("hex")}`,
  }
}
