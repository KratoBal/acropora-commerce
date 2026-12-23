import { DEFAULT_GMAIL_API_URL, DEFAULT_TOKEN_URL } from "../../modules/gmail-notification/gmail-client"

/**
 * THE SHOP'S OWN MAIL GOES OUT FROM COMMERCE, THROUGH GMAIL (acrobot 26254,
 * Balázs's path B): order confirmation and refund notices, sent by the shop,
 * not by the OS. Sender (acrobot 26255): "Acropora tengeri akvarisztika"
 * <webshop@acropora.hu>.
 *
 * OFF BY DEFAULT, AND OFF MEANS ABSENT. Unless ACROPORA_WEBSHOP_MAIL is
 * exactly "on", no notification module entry is declared at all, so the
 * config is what it was before this file existed. On, but without the three
 * Google keys, it is still absent: a missing key is a state (the keys arrive
 * when the deploy is ready, the OS's rule), not a reason to stop the server.
 * `webshopMailState` names which of the three it is, for whoever has to ask.
 *
 * NO KEY IS IN THE REPO OR ANYWHERE YET. The refresh token waits on whether
 * webshop@ is a mailbox of its own (it must be minted for that account).
 */
export const WEBSHOP_MAIL_PROVIDER_RESOLVE = "./src/modules/gmail-notification" as const

export const DEFAULT_WEBSHOP_MAIL_USER = "webshop@acropora.hu"
export const DEFAULT_WEBSHOP_MAIL_USER_NAME = "Acropora tengeri akvarisztika"

export type WebshopMailOptions = {
  clientId: string
  clientSecret: string
  refreshToken: string
  user: string
  userName: string
  apiUrl: string
  tokenUrl: string
  channels: ["email"]
}

export type WebshopMailState = "off" | "on_without_keys" | "on"

const keysOf = (env: NodeJS.ProcessEnv) => ({
  clientId: env.GMAIL_WEBSHOP_CLIENT_ID?.trim(),
  clientSecret: env.GMAIL_WEBSHOP_CLIENT_SECRET?.trim(),
  refreshToken: env.GMAIL_WEBSHOP_REFRESH_TOKEN?.trim(),
})

export const webshopMailState = (env: NodeJS.ProcessEnv = process.env): WebshopMailState => {
  if (env.ACROPORA_WEBSHOP_MAIL?.trim() !== "on") return "off"
  const { clientId, clientSecret, refreshToken } = keysOf(env)
  return clientId && clientSecret && refreshToken ? "on" : "on_without_keys"
}

/**
 * THE STARTUP NOTE FOR A SHOP THAT WILL NOT MAIL (the V0.3 walkthrough, 2026-11-11). With the switch off, or on with a key
 * missing, no mail provider exists and every mail subscriber returns BEFORE it logs: the order confirmation and the withdrawal
 * acknowledgement just do not arrive, and nothing in the log says why. The entrypoint prints this once per start
 * (`scripts/report-webshop-mail-state.ts`). `null` means mail is on. The text names the VARIABLES, never a value.
 */
export const webshopMailStartupNote = (env: NodeJS.ProcessEnv = process.env): string | null => {
  const state = webshopMailState(env)
  if (state === "on") return null
  if (state === "off")
    return (
      "az ACROPORA_WEBSHOP_MAIL nincs bekapcsolva (pontosan `on` kell), ezért a bolt egyetlen levele sem megy ki: " +
      "sem a rendelés visszaigazoló, sem az elállás visszaigazoló, és a naplóban ez máshol nem látszik."
    )
  const missing = (
    [
      ["GMAIL_WEBSHOP_CLIENT_ID", keysOf(env).clientId],
      ["GMAIL_WEBSHOP_CLIENT_SECRET", keysOf(env).clientSecret],
      ["GMAIL_WEBSHOP_REFRESH_TOKEN", keysOf(env).refreshToken],
    ] as const
  )
    .filter(([, value]) => !value)
    .map(([name]) => name)
  return (
    `az ACROPORA_WEBSHOP_MAIL be van kapcsolva, de hiányzik: ${missing.join(", ")}. ` +
    "Kulcs nélkül ugyanaz, mint kikapcsolva: a bolt egyetlen levele sem megy ki, és a naplóban ez máshol nem látszik."
  )
}

export const webshopMailProviders = (
  env: NodeJS.ProcessEnv = process.env
): { resolve: typeof WEBSHOP_MAIL_PROVIDER_RESOLVE; id: "gmail"; options: WebshopMailOptions }[] => {
  if (webshopMailState(env) !== "on") return []
  const { clientId, clientSecret, refreshToken } = keysOf(env)
  return [
    {
      resolve: WEBSHOP_MAIL_PROVIDER_RESOLVE,
      id: "gmail",
      options: {
        clientId: clientId!,
        clientSecret: clientSecret!,
        refreshToken: refreshToken!,
        user: env.GMAIL_WEBSHOP_USER?.trim() || DEFAULT_WEBSHOP_MAIL_USER,
        userName: env.GMAIL_WEBSHOP_USER_NAME?.trim() || DEFAULT_WEBSHOP_MAIL_USER_NAME,
        apiUrl: (env.GMAIL_API_URL?.trim() || DEFAULT_GMAIL_API_URL).replace(/\/+$/, ""),
        tokenUrl: env.GOOGLE_OAUTH_TOKEN_URL?.trim() || DEFAULT_TOKEN_URL,
        channels: ["email"],
      },
    },
  ]
}

/**
 * The notification module entry, or none.
 *
 * DECLARING IT REPLACES MEDUSA'S DEFAULT, IT DOES NOT ADD TO IT. Without an
 * entry, `defineConfig` (@medusajs/utils 2.20.1, define-config.js) declares the
 * notification module with ONE provider: `notification-local` on the `feed`
 * channel (the admin's notification feed). An entry of ours stands in its
 * place, so it carries that provider too, with the same options; otherwise
 * switching the mail on would silently switch the admin feed off. Measured by
 * loading the real `medusa-config.ts` (webshop-mail-medusa-config.unit.spec.ts).
 */
export const MEDUSA_DEFAULT_FEED_PROVIDER = {
  resolve: "@medusajs/medusa/notification-local",
  id: "local",
  options: { name: "Local Notification Provider", channels: ["feed"] },
} as const

export const webshopMailModules = (env: NodeJS.ProcessEnv = process.env) => {
  const providers = webshopMailProviders(env)
  return providers.length
    ? [
        {
          resolve: "@medusajs/medusa/notification" as const,
          options: { providers: [MEDUSA_DEFAULT_FEED_PROVIDER, ...providers] },
        },
      ]
    : []
}

/**
 * THE TEST SHOP'S MAIL GOES TO ONE INTERNAL ADDRESS (acrobot 41809; the same pattern as the OS's
 * PUSH_REDIRECT_TO_USER_IDS, Balázs 2026-09-25): with `ACROPORA_WEBSHOP_MAIL_REDIRECT_TO` set to one
 * address, every shop mail is sent there instead of to the customer, and the original recipient is
 * named in the subject and the body.
 *
 *   unset or blank   no redirect: the mail goes to the customer, exactly as before
 *   one address      the redirect
 *   anything else    `invalid`: the mail is NOT sent. A value that is set but cannot be read as ONE
 *                    address must never fall back to the real recipient: the whole point of the key
 *                    is that nothing reaches a customer from a place that asked for the opposite.
 */
export const WEBSHOP_MAIL_REDIRECT_ENV = "ACROPORA_WEBSHOP_MAIL_REDIRECT_TO"

export type WebshopMailRedirect = { kind: "off" } | { kind: "to"; address: string } | { kind: "invalid" }

// one plain address: no whitespace, no comma or semicolon (a list), no angle brackets (a name part)
const ONE_ADDRESS = /^[^\s@<>,;"']+@[^\s@<>,;"']+\.[^\s@<>,;"']+$/

export const webshopMailRedirect = (env: NodeJS.ProcessEnv = process.env): WebshopMailRedirect => {
  const value = env[WEBSHOP_MAIL_REDIRECT_ENV]
  if (value === undefined || value.trim() === "") return { kind: "off" }
  const address = value.trim()
  return ONE_ADDRESS.test(address) ? { kind: "to", address } : { kind: "invalid" }
}

/** How many entries the redirect value has (a list is `invalid`): the number only, so it can be said where an address may not. */
export const webshopMailRedirectEntries = (env: NodeJS.ProcessEnv = process.env): number =>
  (env[WEBSHOP_MAIL_REDIRECT_ENV] ?? "").split(/[\s,;]+/).filter(Boolean).length

/**
 * A NOT-PRODUCTION SHOP NEVER MAILS A REAL CUSTOMER (acrobot 75952, 2026-12-17). Before this, the only protection was the
 * redirect above: forget to set `ACROPORA_WEBSHOP_MAIL_REDIRECT_TO` on a test shop and a status button in the OS mails a real
 * customer. The default is now the safe side: a shop is production ONLY if `ACROPORA_SHOP_ENV` is exactly `production`; any other
 * value, or none, is a test shop, and a test shop with the mail on but no redirect sends nothing (the mail is not sent, the
 * outbox keeps the row and its error, as for an invalid redirect). The live shop sets `ACROPORA_SHOP_ENV=production` once, at its
 * first deploy.
 */
export const WEBSHOP_SHOP_ENV = "ACROPORA_SHOP_ENV"

export const isProductionShop = (env: NodeJS.ProcessEnv = process.env): boolean => env[WEBSHOP_SHOP_ENV]?.trim() === "production"

/**
 * A TEST SHOP KEEPS ITS MAILS (acrobot 76650, 76657; task teszt-levelgyujto-commerce). With the redirect, every test mail went to one
 * human inbox: a walkthrough sent it about 150 mails, and the fleet could not read any of them. On a shop that is NOT production, the
 * sink decides: `collect` (the default; anything but exactly `redirect`) keeps the mail in the `test_mail` module and sends it to
 * nobody; `redirect` is the old way (the redirect address, or no mail without one). The production shop never reads it.
 */
export const WEBSHOP_MAIL_SINK_ENV = "ACROPORA_WEBSHOP_MAIL_SINK"

export type WebshopMailSink = "collect" | "redirect"

export const webshopMailSink = (env: NodeJS.ProcessEnv = process.env): WebshopMailSink =>
  env[WEBSHOP_MAIL_SINK_ENV]?.trim().toLowerCase() === "redirect" ? "redirect" : "collect"

/** `true`: this shop keeps its mails in the collector instead of sending them. Never on the production shop. */
export const webshopMailCollects = (env: NodeJS.ProcessEnv = process.env): boolean =>
  !isProductionShop(env) && webshopMailSink(env) === "collect"

/** The collector module, on a shop that is not production only (the production shop does not even load it). */
export const testMailModules = (env: NodeJS.ProcessEnv = process.env) =>
  isProductionShop(env) ? [] : [{ resolve: "./src/modules/test-mail" as const }]

/** `true`: the mail must NOT leave (not production, the old redirect way, and no redirect). */
export const webshopMailBlockedWithoutRedirect = (env: NodeJS.ProcessEnv = process.env): boolean =>
  !isProductionShop(env) && !webshopMailCollects(env) && webshopMailRedirect(env).kind === "off"

/**
 * The startup line when the mail is on: what the redirect and the production mark are, and whether the guard lets a mail leave.
 * The NUMBER of redirect addresses is printed, never an address; a set value that is not one address shows how many entries it has.
 */
export const webshopMailGuardLine = (env: NodeJS.ProcessEnv = process.env): string => {
  const redirect = webshopMailRedirect(env)
  const entries = webshopMailRedirectEntries(env)
  const redirectText =
    redirect.kind === "to" ? "be (1 cím)" : redirect.kind === "invalid" ? `ÉRVÉNYTELEN (${entries} bejegyzés, nem egy cím: a levél nem megy ki)` : "ki (0 cím)"
  const production = isProductionShop(env)
  const blocked = webshopMailBlockedWithoutRedirect(env)
  if (webshopMailCollects(env))
    return (
      `átirányítás: ${redirectText}; éles bolt (${WEBSHOP_SHOP_ENV}=production): nem; ` +
      `TESZT-GYŰJTŐ (${WEBSHOP_MAIL_SINK_ENV}): a levelek a test_mail táblába kerülnek, senkinek nem mennek ki.`
    )
  return (
    `átirányítás: ${redirectText}; éles bolt (${WEBSHOP_SHOP_ENV}=production): ${production ? "igen" : "nem"}; ` +
    (blocked
      ? "KÜLDÉS LETILTVA: nem éles bolt átirányítás nélkül nem küld levelet a vevőknek."
      : redirect.kind === "invalid"
        ? "KÜLDÉS LETILTVA: az átirányítás értéke érvénytelen."
        : redirect.kind === "to"
          ? "a levelek az átirányítás címére mennek."
          : "a levelek a vevőkhöz mennek (éles bolt).")
  )
}
