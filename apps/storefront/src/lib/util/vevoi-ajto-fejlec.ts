import { kirakatAlairas } from "./kirakat-alairas"

/**
 * A BELEPES, A REGISZTRACIO ES A JELSZOKERES FEJLECE, csak szerveren. A hatter az alairas nelkuli hivot a sajat cime szerint szamolja
 * (`apps/backend/src/api/direct-caller-limits.ts`); a kirakat minden latogatoja ugyanarrol a szerverrol hiv, ezert alairja a hivast, es
 * maga szamol latogatonkent (`lib/data/belepesi-korlat.ts`). Titok nelkul a hatter sem szamol; a hiany hibasor, tiz percenkent legfeljebb egy.
 */
export const VEVOI_AJTO_FEJLEC = "x-acropora-customer-door"

let szolt = -Infinity

export function vevoiAjtoFejlec(
  env: NodeJS.ProcessEnv = process.env,
  most: number = Date.now(),
): Record<string, string> {
  const alairas = kirakatAlairas("domain:acropora-customer-door:v1", env, most)
  if (alairas) return { [VEVOI_AJTO_FEJLEC]: alairas }
  if (most - szolt >= 10 * 60 * 1000) {
    szolt = most
    console.error(
      "[belepes] nincs STOREFRONT_REVALIDATE_SECRET: a hatter nem tudja, hogy a hivas a kirakate",
    )
  }
  return {}
}
