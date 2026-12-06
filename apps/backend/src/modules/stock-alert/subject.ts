import type { NewsletterLanguage } from "../newsletter/defaults"

/**
 * WHAT A STOCK ALERT IS ABOUT, without Medusa, so the route and its spec share the rules.
 */
export const STOCK_ALERT_KINDS = ["species", "product"] as const
export type StockAlertKind = (typeof STOCK_ALERT_KINDS)[number]

export const STOCK_ALERT_STATUSES = ["pending", "confirmed", "unsubscribed"] as const
export type StockAlertStatus = (typeof STOCK_ALERT_STATUSES)[number]

/**
 * Epithets that name no species: "Acropora sp.", "Acropora cf. tenuis", "Montipora aff. ...". A sign-up for one of
 * them would wait for any unnamed piece of the genus, which is not what the form promises.
 */
const NOT_A_SPECIES = new Set(["sp", "spp", "cf", "aff", "var", "x"])

/**
 * THE SPECIES FROM THE PRODUCT'S TITLE, the storefront's rule (`fajKulcs` in `lib/util/eladott-darab.ts`): the
 * catalogue has no species field, and a coral's title starts with its binomial ("Acropora abrolhosensis ULTRA").
 * The key is lowercased, the label keeps the title's spelling. No binomial, or an epithet that names no species:
 * null, and the page offers no species sign-up. When the species list (korall, fajnev-lista.csv) is in the data,
 * this is the function to replace, on both sides.
 */
export function speciesOfTitle(title: string | null | undefined): { key: string; label: string } | null {
  const m = /^([A-Z][a-z]+)\s+([a-z][a-z-]+)\b/.exec(title?.trim() ?? "")
  if (!m || NOT_A_SPECIES.has(m[2]!)) return null
  return { key: `${m[1]!.toLowerCase()} ${m[2]}`, label: `${m[1]} ${m[2]}` }
}

/**
 * THE CONSENT SENTENCES, korall's (exchange/otletek-2026-11-04/v-feluleti-szovegek.md, V2.4; the product form
 * says "termékről" where the species form says "fajról", V2.6), and their English twins for the English shop (the
 * form is in the page's language, like the newsletter's, and the record must be the sentence the buyer read). THE
 * TEXT IS BALÁZS'S (Eldöntendő thread, 2026-12-01 11:32 UTC, "mehet"; card f4e4832b): one notification, this species or
 * product, the withdrawal by the link in every mail, and the privacy notice beside it. Still open before it goes live:
 * how long a row is kept and whether the mail provider is named in the notice; the sign-up stays behind
 * `ACROPORA_STOCK_ALERT` until the production deploy. A changed sentence is a new consent version (`consentVersion`).
 * The storefront shows these same sentences; its spec reads this file.
 */
export const STOCK_ALERT_CONSENT: Record<NewsletterLanguage, Record<StockAlertKind, string>> = {
  hu: {
    species: "Hozzájárulok, hogy a megadott e-mail-címre egyetlen értesítést küldjetek, amikor ilyen fajt újra kaptok. A hozzájárulásomat bármikor visszavonhatom a levélben lévő leiratkozó linken.",
    product: "Hozzájárulok, hogy a megadott e-mail-címre egyetlen értesítést küldjetek, amikor ez a termék újra kapható. A hozzájárulásomat bármikor visszavonhatom a levélben lévő leiratkozó linken.",
  },
  en: {
    species: "I agree that you send one notification to the e-mail address I gave when you have this species again. I can withdraw my consent at any time with the unsubscribe link in the e-mail.",
    product: "I agree that you send one notification to the e-mail address I gave when this product is available again. I can withdraw my consent at any time with the unsubscribe link in the e-mail.",
  },
}

/** The one switch: the sign-up and its confirmation mail, on the test shop only, until the texts are approved. */
export const STOCK_ALERT_ENV = "ACROPORA_STOCK_ALERT"

export const stockAlertOn = (env: NodeJS.ProcessEnv = process.env): boolean => env[STOCK_ALERT_ENV]?.trim() === "on"
