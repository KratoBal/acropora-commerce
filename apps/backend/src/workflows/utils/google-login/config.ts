/**
 * GOOGLE SIGN-IN FOR CUSTOMERS (card 28d69de0; Balázs 2026-12-14 06:57 UTC "Mehet"; the TEST shop only). The provider is Medusa's own, `@medusajs/medusa/auth-google` (2.23), on the CUSTOMER actor
 * next to the email-and-password one.
 *
 * AN EXPLICIT SWITCH, DEFAULT OFF (barracuda's pre-launch list 3.2, 2026-12-14; acrobot 72017): `ACROPORA_GOOGLE_LOGIN=on`. The keys alone no longer turn the feature on: keys put into the
 * live backend before slice 3 (the confirmation mail, the derived key) would make a gmail customer's never-verified password vanish WITHOUT a notice (the notice only logs today), so the
 * rule "the keys go in only after slice 3" is not left to a sentence. Only the exact `on` switches it on (anything else, a missing value, `true`, `1`, is off), the same strictness as the
 * storefront's `ACROPORA_A2_AKTIV`. Both the switch AND the three keys are needed; with either missing, the config is what it was.
 *
 * NO KEYS, NO PROVIDER, AND NO CHANGE AT ALL. The provider's `validateOptions` throws on a missing client id, secret or callback, and a throwing auth provider stops the auth module, the admin login with it.
 * So unless all three of `GOOGLE_AUTH_CLIENT_ID`, `GOOGLE_AUTH_CLIENT_SECRET` and `GOOGLE_AUTH_CALLBACK_URL` are set, this file returns NOTHING: no module entry, no auth method, and the config is exactly what it was.
 * (The same shape as `stripeProviders`: this file is also loaded by the image build, which has no runtime environment, so it cannot refuse.)
 *
 * DECLARING THE AUTH MODULE REPLACES ITS DEFAULTS: the default provider list (emailpass) goes, so the emailpass entry is written out here again, with the id the stock default uses (`emailpass`),
 * or the shop's password login and the admin login would stop. The customer's auth methods then name both; the `user` methods (the admin) stay what `defineConfig` gives them.
 *
 * The callback address is the STOREFRONT page that finishes the sign-in (`/{country}/auth/google/callback`): Google sends the visitor back there with the code. The storefront names the address it wants
 * in the request body (the provider takes `callback_url` from the body and falls back to this one); Google itself accepts only the addresses registered on the OAuth client, so a body cannot point elsewhere.
 */
export type GoogleAuthKeys = {
  clientId: string
  clientSecret: string
  callbackUrl: string
}

export type GoogleAuthState = "off" | "on"

const storefrontCallback = (env: NodeJS.ProcessEnv): string | undefined => {
  const raw = env.ACROPORA_STOREFRONT_URL?.trim()
  if (!raw) return undefined
  try {
    const url = new URL(raw)
    return url.protocol === "https:" ? `${url.origin}/hu/auth/google/callback` : undefined
  } catch {
    return undefined
  }
}

export const googleAuthKeys = (
  env: NodeJS.ProcessEnv = process.env
): GoogleAuthKeys | null => {
  if (env.ACROPORA_GOOGLE_LOGIN?.trim() !== "on") return null
  const clientId = env.GOOGLE_AUTH_CLIENT_ID?.trim()
  const clientSecret = env.GOOGLE_AUTH_CLIENT_SECRET?.trim()
  // the callback: named by GOOGLE_AUTH_CALLBACK_URL, else the storefront's own page on the shop's address (`ACROPORA_STOREFRONT_URL`, https only)
  const callbackUrl = env.GOOGLE_AUTH_CALLBACK_URL?.trim() || storefrontCallback(env)
  return clientId && clientSecret && callbackUrl
    ? { clientId, clientSecret, callbackUrl }
    : null
}

export const googleAuthState = (
  env: NodeJS.ProcessEnv = process.env
): GoogleAuthState => (googleAuthKeys(env) ? "on" : "off")

/** The auth module entry for `modules` in the config: empty without the three keys. */
export const googleAuthModules = (env: NodeJS.ProcessEnv = process.env) => {
  const keys = googleAuthKeys(env)
  if (!keys) return []
  return [
    {
      resolve: "@medusajs/medusa/auth" as const,
      dependencies: ["cache", "logger"],
      options: {
        providers: [
          { resolve: "@medusajs/medusa/auth-emailpass", id: "emailpass" },
          {
            resolve: "@medusajs/medusa/auth-google",
            id: "google",
            options: {
              clientId: keys.clientId,
              clientSecret: keys.clientSecret,
              callbackUrl: keys.callbackUrl,
            },
          },
        ],
      },
    },
  ]
}

/** `authMethodsPerActor` for the customer: both methods with the keys, `null` (leave the default) without. */
export const googleAuthCustomerMethods = (
  env: NodeJS.ProcessEnv = process.env
): string[] | null => (googleAuthKeys(env) ? ["emailpass", "google"] : null)
