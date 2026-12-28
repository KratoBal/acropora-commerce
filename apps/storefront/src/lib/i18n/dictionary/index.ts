import { DEFAULT_LOCALE, type Locale } from "../locale"
import { en } from "./en"
import { hu } from "./hu"

/** The shape of a dictionary: the Hungarian one with every leaf a plain `string` (so the English one need not repeat the exact words). */
type DeepString<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepString<T[K]>
}
export type Dictionary = DeepString<typeof hu>

/** Every key as a dotted path: `category.addToCart`, `category.helper.livestock.title`. */
type Paths<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string
    ? `${P}${K}`
    : Paths<T[K], `${P}${K}.`>
}[keyof T & string]
export type Key = Paths<Dictionary>

const dictionaries: Record<Locale, Dictionary> = { hu, en }

export const getDictionary = (locale: Locale): Dictionary =>
  dictionaries[locale] ?? dictionaries[DEFAULT_LOCALE]

export type Params = Record<string, string | number>
export type Translate = (key: Key, params?: Params) => string

/** `{name}` placeholders filled from `params`; a placeholder without a value is left as written (visible, not silent). */
export const fill = (text: string, params?: Params): string =>
  params
    ? text.replace(/\{(\w+)\}/g, (whole, name: string) =>
        name in params ? String(params[name]) : whole,
      )
    : text

const lookup = (dictionary: Dictionary, key: string): string | undefined => {
  let node: unknown = dictionary
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object") return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === "string" ? node : undefined
}

/** The edited customer texts of one language, `{ key: text }`, as the shop stores them (`GET /store/customer-texts`, card 7bfca4eb). */
export type Overrides = Readonly<Record<string, string>>

/**
 * The translator for a language. A key the language lacks falls back to the Hungarian text, and a key neither has to the key itself:
 * a gap shows as a gap, never as an empty string. (The types make both impossible for a typed `Key`; this is for a key built at run time.)
 *
 * `overrides`: the customer texts edited in the OS for THIS language, laid over the dictionary. Only that language's own override
 * counts: an English page without an English override shows the English dictionary text, not the edited Hungarian one. On the server
 * they come from `vevoiForditas` (`lib/i18n/vevoi-forditas.ts`), in the browser from `useTranslate` (the page's provider).
 */
export const translator = (
  locale: Locale,
  overrides?: Overrides,
): Translate => {
  const dictionary = getDictionary(locale)
  return (key, params) =>
    fill(
      (overrides && Object.hasOwn(overrides, key)
        ? overrides[key]
        : undefined) ??
        lookup(dictionary, key) ??
        lookup(dictionaries[DEFAULT_LOCALE], key) ??
        key,
      params,
    )
}

/** The groups of the dictionary that hold the Hungarian text exactly as another system (the OS) stores it, so it can be looked up by that text. */
export type KnownGroup =
  | "headerText"
  | "footerText"
  | "newsletter"
  | "homeText"
  | "slideText"
  | "frameText"

/**
 * THE HUNGARIAN DEFAULTS IN USE BEFORE THE 2026-12-28 WORDING: the OS may have stored them (a saved footer or newsletter row), so
 * they are recognised too and the English page stays English. The Hungarian page shows a stored text as written.
 */
export const RETIRED_HU: Partial<Record<KnownGroup, Record<string, string>>> = {
  headerText: {
    bar1: "Élőállat kizárólag személyes átvétellel, a budapesti boltban",
    bar2: "Technika és vegyszer: Foxpost csomagpont és GLS házhozszállítás",
  },
  footerText: { home: "Nyitóoldal" },
  newsletter: {
    text: "Iratkozz fel a hírlevelünkre és értesülj elsőként az újdonságokról, akciókról, ajánlatokról!",
  },
  homeText: {
    mit1L2Felirat: "SPS korallok",
    mit1L3Felirat: "LPS korallok",
    halado1Cim: "SPS frag-ok, eredet szerint",
    halado4Cim: "Vezérlés és dózispumpák",
    korall3Szoveg: "Szállítási tudnivalók, akklimatizálási útmutató.",
    szolg3Szoveg: "Szivattyúk, lámpák, fölözők és vezérlők javítása.",
    boltSzoveg:
      "Az élőállatot csak személyesen adjuk át, így biztosan egészségesen és jól csomagolva viszed haza.",
  },
  slideText: {
    s02: "A zátonyod darabjait egyenként válogatjuk.",
    s03: "Egyedi korallok, amelyeket pontosan úgy kapsz meg, ahogy a fotón látod. Mellé technika, vegyszer és tanács azoktól, akik maguk is zátonyakváriumot tartanak.",
    s08: "Zátonyakvárium közelről, korallokkal",
    s22: "A fotón: általunk telepített zátonyakvárium",
  },
}

/**
 * The English (or other non-default) text for a Hungarian text that a system outside the code stores and shows: the OS editor writes
 * its Hungarian defaults back, so the shop recognises them by their exact words. `undefined` when the language is the default one or
 * the text is not one of the known defaults: such a text was written by a person and is shown as written.
 */
export const knownText = (
  locale: Locale,
  group: KnownGroup,
  text: string,
): string | undefined => {
  if (locale === DEFAULT_LOCALE) return undefined
  const source = dictionaries[DEFAULT_LOCALE][group] as Record<string, string>
  const target = getDictionary(locale)[group] as Record<string, string>
  const name =
    Object.keys(source).find((k) => source[k] === text) ??
    Object.entries(RETIRED_HU[group] ?? {}).find(([, v]) => v === text)?.[0]
  return name === undefined ? undefined : target[name]
}
