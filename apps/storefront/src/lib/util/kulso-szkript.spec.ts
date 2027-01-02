import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"

import { afterEach, describe, expect, it } from "vitest"

import {
  kulsoSzkriptBetoltve,
  kulsoSzkriptMehet,
  NYITOTT_LAPOK,
  ujDokumentumKell,
} from "./kulso-szkript"

/*
  WHAT TURNS THIS RED: an outside script allowed on the checkout, in the account, on the sign-in and password pages or on a page a mail's link opens; a
  new page of the shop on which nobody decided; the confirmation page open to the widget too, or closed to the measurement (the purchase is said there).
*/
const APP = join(__dirname, "../../app/[countryCode]")
/** Pages where no outside script runs, each with a reason. */
const ZART = [
  "account",
  "auth", // back from a sign-in at another provider
  "checkout",
  "elfelejtett-jelszo",
  "uj-jelszo",
  "email-megerosites", // the link of the address confirmation mail
  "ertesites", // the links of the stock alert mail
  "hirlevel", // the links of the newsletter mail
  "rendeles-fizetese", // the payment link
  "kosar-link", // the link of a telephone order's cart: the token is in the address
  "rendeles-megtekintese",
  "order", // for the widget; the measurement has it
  // previews, never a buyer's page
  "kezdolap-elonezet",
  "uj-kezdolap",
  "uj-termek",
]

const lapok = (): string[] => {
  const ki = new Set<string>()
  const jar = (dir: string) => {
    for (const nev of readdirSync(dir)) {
      if (!statSync(join(dir, nev)).isDirectory()) continue
      if (/^\(.*\)$/.test(nev)) jar(join(dir, nev))
      else if (!/^(%5F|@|_|\[)/.test(nev)) ki.add(nev)
    }
  }
  jar(APP)
  return Array.from(ki).sort()
}

afterEach(() => {
  delete (window as { __acrKulsoSzkript?: unknown }).__acrKulsoSzkript
})

describe("a lapok listája", () => {
  it("a bolt minden lapjáról van döntés, és egyik sem áll mindkét helyen", () => {
    const mind = lapok()
    expect(mind).toContain("checkout")
    expect(mind).toContain("termek")
    expect(mind.length).toBeGreaterThan(25)
    const nyitott = NYITOTT_LAPOK.filter(Boolean)
    expect(nyitott.filter((lap) => ZART.includes(lap))).toEqual([])
    expect(
      mind.filter((lap) => !nyitott.includes(lap) && !ZART.includes(lap)),
    ).toEqual([])
    expect(nyitott.filter((lap) => !mind.includes(lap))).toEqual([])
  })

  it.each(ZART)("%s: a widget sehol, mérés csak a visszaigazolón", (lap) => {
    for (const ut of [`/hu/${lap}`, `/en/${lap}/valami?x=1`]) {
      expect(kulsoSzkriptMehet(ut, "widget")).toBe(false)
      expect(kulsoSzkriptMehet(ut, "merokod")).toBe(lap === "order")
    }
  })

  it("a kezdőlap, a termék, a lapozott és szűrt alak, a kosár nyitott; ismeretlen lap zárt", () => {
    for (const ut of [
      "/hu",
      "/en",
      "/hu/termek/x",
      "/hu/_p/2/categories/x",
      "/hu/_szurt/store",
      "/hu/cart?elkelt=1",
      "/hu/jogi/aszf",
    ]) {
      expect(kulsoSzkriptMehet(ut, "widget")).toBe(true)
      expect(kulsoSzkriptMehet(ut, "merokod")).toBe(true)
    }
    for (const ut of [
      "/hu/uj-lap",
      "/hu/Checkout",
      "/hu/_v/a/checkout",
      "/hu/checkout#x",
    ])
      expect(kulsoSzkriptMehet(ut, "merokod")).toBe(false)
  })
})

describe("kell-e új dokumentum", () => {
  it("csak akkor, ha már fut olyan szkript, ami ott nem futhat", () => {
    expect(ujDokumentumKell("/hu/checkout")).toBe(false)
    kulsoSzkriptBetoltve("merokod")
    expect(ujDokumentumKell("/hu/checkout")).toBe(true)
    expect(ujDokumentumKell("/hu/order/1/confirmed")).toBe(false)
    expect(ujDokumentumKell("/hu/store")).toBe(false)
    kulsoSzkriptBetoltve("widget")
    expect(ujDokumentumKell("/hu/order/1/confirmed")).toBe(true)
    expect(ujDokumentumKell("/hu/store")).toBe(false)
  })
})
