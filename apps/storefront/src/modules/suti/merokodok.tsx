"use client"

import { usePathname } from "next/navigation"
import { useEffect, useRef, useState } from "react"

import {
  gtagScriptCim,
  kampanyLekerdezes,
  lathatoUtvonal,
  latszoReferrer,
  merheto,
  META_SCRIPT_CIM,
  metaMerheto,
  mitToltsunk,
  sutiDomainek,
  torlendoSutik,
  vanMerokod,
  type MerokodAzonositok,
} from "@lib/util/merokodok"
import {
  gtagParameterek,
  MEROKOD_ESEMENY,
  metaHivas,
  tisztaEsemeny,
  type MerokodEsemeny,
} from "@lib/util/merokod-esemenyek"
import {
  kulsoSzkriptBetoltve,
  kulsoSzkriptMehet,
} from "@lib/util/kulso-szkript"
import {
  consentJelek,
  olvasDontes,
  SUTI_DONTES_ESEMENY,
  type SutiDontes,
} from "@lib/util/suti-hozzajarulas"

type Fuggveny = (...argumentumok: unknown[]) => void
type Ablak = Window & {
  gtag?: Fuggveny
  fbq?: Fuggveny & {
    callMethod?: Fuggveny
    queue?: unknown[][]
    push?: unknown
    loaded?: boolean
    version?: string
  }
  _fbq?: unknown
}

const ELKULDVE_KULCS = "acr-merokod-elkuldve"
const ELKULDVE_LEGFELJEBB = 50
const SOR_LEGFELJEBB = 10
const SOR_ELET_MS = 10 * 60 * 1000

/** Whether an order's purchase was already sent from this browser (a reload or a second visit of the confirmation page must not send it again). */
function elkuldve(kulcs: string): boolean {
  try {
    const lista = JSON.parse(
      window.localStorage.getItem(ELKULDVE_KULCS) ?? "[]",
    )
    return Array.isArray(lista) && lista.includes(kulcs)
  } catch {
    return false
  }
}

function elkuldveJelol(kulcs: string): void {
  try {
    const regi = JSON.parse(window.localStorage.getItem(ELKULDVE_KULCS) ?? "[]")
    const lista = (Array.isArray(regi) ? regi : []).filter((x) => x !== kulcs)
    lista.push(kulcs)
    window.localStorage.setItem(
      ELKULDVE_KULCS,
      JSON.stringify(lista.slice(-ELKULDVE_LEGFELJEBB)),
    )
  } catch {
    // no storage: the order's number is still the Meta event id and GA4's transaction id, which dedupe on their side
  }
}

const egyediAzonosito = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

const GTAG_SCRIPT_ID = "acropora-gtag"
const META_SCRIPT_ID = "acropora-fbevents"

/** Egy kulso scriptet egyszer, azonositoval illeszt a lapba. */
function scriptBetoltese(azonosito: string, cim: string): void {
  if (document.getElementById(azonosito)) return
  const elem = document.createElement("script")
  elem.id = azonosito
  elem.async = true
  elem.src = cim
  document.head.appendChild(elem)
}

/** A Meta-pixel szabvanyos betoltoje, beagyazott szkript nelkul: a `fbq` varakozosor, majd a script. */
function fbqAlap(ablak: Ablak): void {
  if (ablak.fbq) return
  const n = ((...argumentumok: unknown[]) => {
    if (n.callMethod) n.callMethod(...argumentumok)
    else n.queue!.push(argumentumok)
  }) as NonNullable<Ablak["fbq"]>
  n.push = n
  n.loaded = true
  n.version = "2.0"
  n.queue = []
  ablak.fbq = n
  if (!ablak._fbq) ablak._fbq = n
}

/** A kategoria sutijeinek torlese minden szoba johato domainen. */
function sutikTorlese(kategoria: "statisztika" | "marketing"): void {
  for (const nev of torlendoSutik(document.cookie, kategoria))
    for (const domain of sutiDomainek(window.location.hostname))
      document.cookie =
        `${nev}=; Path=/; Max-Age=0` + (domain ? `; Domain=${domain}` : "")
}

/**
 * A MEROKODOK (GA4, GOOGLE ADS, META PIXEL) A HOZZAJARULAS MOGOTT (kartya dc8cabd2). A tiszta szabalyok a
 * `lib/util/merokodok.ts`-ben vannak; ez csak vegrehajt.
 *
 * - AMIG NINCS ERVENYES DONTES VAGY NINCS BEKOTOTT AZONOSITO: SEMMI (nincs script, nincs hivas, nincs suti).
 * - Statisztika megadva: GA4 (`gtag.js`). Marketing megadva: Google Ads es Meta pixel.
 * - Visszavonas: a Consent Mode `denied`-ot a suti-ablak kuldi; ez torli a kategoria sutijeit (a visszavonas a mar
 *   elhelyezettekre is hat), a pixelnek `consent revoke`-ot kuld, es a mero script tobbet NEM kap esemenyt. A betoltott scriptet
 *   az oldal nem tudja kiszedni: a kovetkezo betoltesnel mar nem toltodik.
 * - Esemeny csak az oldalmegtekintes (acrobot: a kereskedelmi esemenyek kulon szelet). A rendeles es a fiok lapjarol nincs
 *   esemeny, es a `page_location` ott altalanos utvonal (token az URL-ben).
 */
export default function Merokodok(props: {
  ga4: string | null
  ads: string | null
  meta: string | null
}) {
  const { ga4, ads, meta } = props
  const pathname = usePathname() ?? ""
  const [dontes, setDontes] = useState<SutiDontes | null>(null)
  const sor = useRef<Array<{ esemeny: MerokodEsemeny; ido: number }>>([])
  const kuldRef = useRef<() => void>(() => undefined)
  const allapot = useRef({
    ga4: false,
    ads: false,
    meta: false,
    gtagJs: false,
    metaInit: false,
    // az utolso lap, amelyiknek az oldalmegtekintese az adott eszkoznek mar kiment (eszkozonkent: egy ujonnan megadott
    // kategoria a mar latott lapot is megkapja, a mar kapott eszkoz nem kap duplat)
    utolso: { ga4: "", ads: "", meta: "" },
    // a latszo elozo lap (`page_referrer`): az elso lapon a megtisztitott `document.referrer`, utana az elozo lap LATSZO cime
    lapok: { jelenlegi: "", elozo: null as string | null },
  })

  /*
    THE E-COMMERCE EVENTS (view_item, add_to_cart, begin_checkout, purchase) go through the SAME gate as the page views: a tool is "active" only after the
    visitor's decision loaded it (`allapot.current.ga4/ads/meta`). An event that finds no active tool WAITS (ten at most, ten minutes at most); a decision that
    refuses both categories empties the wait. GA4 gets all four (statistics consent), Meta all four with an `eventID` (marketing consent), Google Ads only the
    purchase (marketing consent). A purchase is sent once per order from this browser.
  */
  // the sender sees the latest state: it is renewed after every render, before the effects below use it
  useEffect(() => {
    kuldRef.current = () => {
      const ablak = window as Ablak
      const a = allapot.current
      if (dontes && !dontes.statisztika && !dontes.marketing) {
        sor.current = []
        return
      }
      const most = Date.now()
      const marad: typeof sor.current = []
      for (const elem of sor.current) {
        const e = elem.esemeny
        if (most - elem.ido > SOR_ELET_MS) continue
        const kulcs = e.nev === "purchase" ? `purchase:${e.tranzakcio}` : null
        if (kulcs && elkuldve(kulcs)) continue
        let elment = false
        if (a.ga4 && ga4 && ablak.gtag) {
          ablak.gtag("event", e.nev, { ...gtagParameterek(e), send_to: [ga4] })
          elment = true
        }
        if (e.nev === "purchase" && a.ads && ads && ablak.gtag) {
          ablak.gtag("event", "purchase", {
            ...gtagParameterek(e),
            send_to: [ads],
          })
          elment = true
        }
        if (a.meta && meta && ablak.fbq) {
          const hivas = metaHivas(e, egyediAzonosito())
          ablak.fbq("track", hivas.nev, hivas.parameterek, {
            eventID: hivas.eventID,
          })
          elment = true
        }
        if (elment) {
          if (kulcs) elkuldveJelol(kulcs)
        } else marad.push(elem)
      }
      sor.current = marad
    }
  })

  useEffect(() => {
    if (!vanMerokod({ ga4, ads, meta })) return
    const figyel = (ev: Event) => {
      const esemeny = tisztaEsemeny((ev as CustomEvent).detail)
      if (!esemeny) return
      sor.current = [...sor.current, { esemeny, ido: Date.now() }].slice(
        -SOR_LEGFELJEBB,
      )
      kuldRef.current()
    }
    window.addEventListener(MEROKOD_ESEMENY, figyel)
    return () => window.removeEventListener(MEROKOD_ESEMENY, figyel)
  }, [ga4, ads, meta])

  useEffect(() => {
    if (!vanMerokod({ ga4, ads, meta })) return
    setDontes(olvasDontes(document.cookie))
    // A DONTES VALTOZASA (megadas VAGY visszavonas): az uj dontes beolvasva, es amit a vevo MOST utasitott el, annak a sutijei
    // torlodnek akkor is, ha ezen a lapon a merokod nem toltodott be (a suti egy korabbi laprol maradt): a visszavonas nem csak
    // a jovore hat.
    const valtozas = () => {
      const uj = olvasDontes(document.cookie)
      setDontes(uj)
      if (!uj) return
      if (!uj.statisztika) sutikTorlese("statisztika")
      if (!uj.marketing) {
        ;(window as Ablak).fbq?.("consent", "revoke")
        sutikTorlese("marketing")
      }
    }
    window.addEventListener(SUTI_DONTES_ESEMENY, valtozas)
    return () => window.removeEventListener(SUTI_DONTES_ESEMENY, valtozas)
  }, [ga4, ads, meta])

  useEffect(() => {
    const azon: MerokodAzonositok = { ga4, ads, meta }
    if (!vanMerokod(azon)) return
    const ablak = window as Ablak
    const mit = mitToltsunk(dontes, azon)
    const a = allapot.current
    const sajatOrigin = window.location.origin
    const lapvaltas = () => {
      if (a.lapok.jelenlegi === pathname) return
      a.lapok.elozo = a.lapok.jelenlegi
        ? sajatOrigin + lathatoUtvonal(a.lapok.jelenlegi)
        : latszoReferrer(document.referrer, sajatOrigin)
      a.lapok.jelenlegi = pathname
    }

    // --- visszavonas: a betoltott eszkoz tobbet nem kap esemenyt (a sutik torlese a valtozas-figyelon ment)
    if (a.ga4 && !mit.ga4) {
      a.ga4 = false
      a.utolso.ga4 = ""
    }
    if (a.ads && !mit.ads) {
      a.ads = false
      a.utolso.ads = ""
    }
    if (a.meta && !mit.meta) {
      a.meta = false
      a.utolso.meta = ""
    }

    /*
      ZART LAP (penztar, fiok, jelszo, levelbol nyilo lap: `lib/util/kulso-szkript.ts`): se betoltes, se oldalmegtekintes. Az elozo lap latszo cime
      azert tovabbmegy, a kovetkezo nyitott lapnak kell.
    */
    if (!kulsoSzkriptMehet(pathname, "merokod")) {
      lapvaltas()
      return
    }

    // --- Google (GA4 es Ads: egyetlen gtag.js)
    const gtagCim = gtagScriptCim(mit)
    if (gtagCim && ablak.gtag) {
      if (!a.gtagJs) {
        scriptBetoltese(GTAG_SCRIPT_ID, gtagCim)
        kulsoSzkriptBetoltve("merokod")
        ablak.gtag("js", new Date())
        a.gtagJs = true
      }
      // a kategoria jelei frissitve (a suti-ablak is kuldi; ez a tarolt dontessel indulo lapot is lefedi)
      if (dontes) ablak.gtag("consent", "update", consentJelek(dontes))
      for (const [kulcs, azonosito] of [
        ["ga4", mit.ga4],
        ["ads", mit.ads],
      ] as const) {
        if (azonosito && !a[kulcs]) {
          ablak.gtag("config", azonosito, { send_page_view: false })
          a[kulcs] = true
        }
      }
    }

    // --- Meta pixel
    if (mit.meta && !a.meta) {
      fbqAlap(ablak)
      scriptBetoltese(META_SCRIPT_ID, META_SCRIPT_CIM)
      kulsoSzkriptBetoltve("merokod")
      // az automatikus esemenyek (kattintas, oldal-metaadat) az URL-t olvasnak: kikapcsolva, csak a sajat esemenyeink mennek
      // visszavonas utan ujra megadva: a pixel consent-je ujra enged (elso betolteskor ez nem hat)
      ablak.fbq?.("consent", "grant")
      if (!a.metaInit) {
        ablak.fbq?.("set", "autoConfig", false, mit.meta)
        ablak.fbq?.("init", mit.meta)
        a.metaInit = true
      }
      a.meta = true
    }

    // --- a latszo elozo lap: lapvaltasonkent egyszer, a merokod betoltesetol fuggetlenul (a hozzajarulas kesobb is johet)
    lapvaltas()

    // --- oldalmegtekintes (egyszer lapvaltasonkent), csak ahol van mit mondani
    if (a.ga4 || a.ads || a.meta) {
      const latszo = lathatoUtvonal(pathname)
      // a latszo cim: az utvonal, es a lekerdezesbol CSAK a kampany-parameterek (a hirdetes-hozzarendelesnek kellenek);
      // az altalanos (rendeles, fiok) utvonalnak nincs lekerdezese
      const latszoCim =
        sajatOrigin +
        latszo +
        (merheto(pathname) ? kampanyLekerdezes(window.location.search) : "")
      const elozo = a.lapok.elozo ? { page_referrer: a.lapok.elozo } : {}
      if (ablak.gtag && (a.ga4 || a.ads)) {
        // a mero script automatikus esemenyei is ezt az utat latjak, nem az igazi cimet
        ablak.gtag("set", {
          page_location: latszoCim,
          page_path: latszo,
          ...elozo,
        })
      }
      if (merheto(pathname)) {
        const cel: string[] = []
        if (a.ga4 && mit.ga4 && a.utolso.ga4 !== pathname) {
          cel.push(mit.ga4)
          a.utolso.ga4 = pathname
        }
        if (a.ads && mit.ads && a.utolso.ads !== pathname) {
          cel.push(mit.ads)
          a.utolso.ads = pathname
        }
        if (cel.length && ablak.gtag)
          ablak.gtag("event", "page_view", {
            send_to: cel,
            page_location: latszoCim,
            page_path: latszo,
            page_title: document.title,
            ...elozo,
          })
        if (a.meta && a.utolso.meta !== pathname) {
          a.utolso.meta = pathname
          // a pixel a valodi cimet es a valodi referrert olvassa (nem irhato felul): csak tiszta cimen es tiszta referrerrel megy
          if (
            metaMerheto(
              pathname,
              window.location.search,
              window.location.hash,
              document.referrer,
              sajatOrigin,
            )
          )
            ablak.fbq?.("track", "PageView")
        }
      }
    }
    kuldRef.current()
  }, [dontes, pathname, ga4, ads, meta])

  return null
}
