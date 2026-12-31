import { kirakatAlairas } from "./kirakat-alairas"

/**
 * A FELIRATKOZASOK FEJLECE, csak szerveren: a hatter ezzel tudja, hogy a keres a kirakat szerverebol jon (`kirakat-alairas.ts`). A masik
 * oldal: `apps/backend/src/api/store/newsletter-subscriptions/sign-up-gate.ts`. Titok nelkul (helyi futas) nincs fejlec, es a hatter sem ker.
 */
export const FELIRATKOZAS_FEJLEC = "x-acropora-sign-up"

export function feliratkozasFejlec(
  env: NodeJS.ProcessEnv = process.env,
  most: number = Date.now(),
): Record<string, string> {
  const alairas = kirakatAlairas("domain:acropora-sign-up:v1", env, most)
  return alairas ? { [FELIRATKOZAS_FEJLEC]: alairas } : {}
}
