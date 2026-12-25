/**
 * THE CONVERSATION WITH SUTYERAK (card 99a83bee, contract `lib/sutyerak/szerzodes.ts`). It lives outside React: the window is
 * closed and opened again, and a navigation from the home page to a product page swaps the frame, while a question in flight
 * must still arrive.
 *
 * WHERE IT IS KEPT: `sessionStorage` (until the tab is closed, across page loads). The server stores nothing of a guest's text.
 * If the storage throws (blocked site data), the conversation lives in memory and nothing fails.
 */
import { ablakNyitva, tar } from "@lib/sutyerak/allapot"
import {
  elozmenyKuldeshez,
  FELAD_MS,
  LASSU_MS,
  SUTYERAK_UT,
  valaszOlvas,
  vevoKorlatja,
  type KorlatKi,
  type SutyerakBeallitas,
  type SutyerakKartya,
  type SutyerakUzenet,
} from "@lib/sutyerak/szerzodes"

export type AblakUzenet = SutyerakUzenet & {
  kartyak?: SutyerakKartya[]
  kollega?: boolean
}

/** The question that has no answer (yet). It is not part of the history that travels with the next question. */
export type Fuggo = { kerdes: string; termek?: string } & (
  { fazis: "var" | "lassu" | "hiba" } | { fazis: "korlat"; ki: KorlatKi }
)

export type Beszelgetes = {
  uzenetek: AblakUzenet[]
  fuggo: Fuggo | null
  /** The text in the input field. */
  piszkozat: string
}

const URES: Beszelgetes = { uzenetek: [], fuggo: null, piszkozat: "" }

export const TAROLO_KULCS = "acropora.sutyerak.beszelgetes"
export const REJTVE_KULCS = "acropora.sutyerak.rejtve"

export const beszelgetes = tar<Beszelgetes>(URES)
/** `null` until the route answered: nothing of the chat is drawn before that. */
export const beallitas = tar<SutyerakBeallitas | null>(null)
/** The visitor hid the figure with its X; the footer link brings it back. */
export const rejtve = tar(false)
/**
 * How many frames have the chat on them now. The footer link shows only then: the checkout draws the same footer, and the
 * setting loaded on a shop page is still in memory there.
 */
export const szigetFent = tar(0)

/** Whether the stored conversation was written while signed in: such a one is not shown to the next person on the computer. */
let belepveIrtak = false
type Keres = { megszakito: AbortController; idok: number[] }
let folyamatban: Keres | null = null

function olvas(kulcs: string): string | null {
  try {
    return window.sessionStorage.getItem(kulcs)
  } catch {
    return null
  }
}

function ir(kulcs: string, ertek: string | null): void {
  try {
    if (ertek === null) window.sessionStorage.removeItem(kulcs)
    else window.sessionStorage.setItem(kulcs, ertek)
  } catch {
    // blocked or full storage: the conversation stays in memory
  }
}

function mentes(a: Beszelgetes): void {
  // a question without an answer comes back after a reload as the text of the field, not as a bubble nobody answers
  const piszkozat = a.piszkozat || a.fuggo?.kerdes || ""
  ir(
    TAROLO_KULCS,
    a.uzenetek.length || piszkozat
      ? JSON.stringify({
          uzenetek: a.uzenetek,
          piszkozat,
          belepve: belepveIrtak,
        })
      : null,
  )
}

function legyen(uj: Beszelgetes): void {
  beszelgetes.legyen(uj)
  mentes(uj)
}

/**
 * A card with a missing or a wrong field would break the whole window when drawn, so it is left out, whether it came from the
 * route or from the storage. A picture address the image component cannot read counts as no picture.
 */
export function joKartyak(kartyak: unknown): SutyerakKartya[] {
  if (!Array.isArray(kartyak)) return []
  return (kartyak as (Partial<SutyerakKartya> | null)[])
    .filter(
      (k): k is SutyerakKartya =>
        !!k &&
        typeof k.handle === "string" &&
        !!k.handle &&
        typeof k.nev === "string" &&
        (k.ar === null ||
          (typeof k.ar?.most === "number" &&
            (k.ar.eredeti === null || typeof k.ar.eredeti === "number"))),
    )
    .slice(0, 3)
    .map((k) => ({
      ...k,
      kep:
        typeof k.kep === "string" && /^(https?:\/\/|\/)/.test(k.kep)
          ? k.kep
          : null,
      rendelheto: k.rendelheto === true,
    }))
}

const uzenetE = (u: unknown): u is AblakUzenet => {
  const m = u as AblakUzenet | null
  return (
    !!m &&
    (m.ki === "vevo" || m.ki === "sutyerak") &&
    typeof m.szoveg === "string"
  )
}

/** The stored conversation and the hidden mark, read once the page is in the browser. */
export function betoltes(): void {
  if (olvas(REJTVE_KULCS)) rejtve.legyen(true)
  const a = beszelgetes.most()
  if (a.uzenetek.length || a.fuggo || a.piszkozat) return
  try {
    const t = JSON.parse(olvas(TAROLO_KULCS) ?? "null") as {
      uzenetek?: unknown
      piszkozat?: unknown
      belepve?: unknown
    } | null
    if (!t || !Array.isArray(t.uzenetek)) return
    belepveIrtak = t.belepve === true
    beszelgetes.legyen({
      uzenetek: t.uzenetek
        .filter(uzenetE)
        .map((u) => (u.kartyak ? { ...u, kartyak: joKartyak(u.kartyak) } : u)),
      fuggo: null,
      piszkozat: typeof t.piszkozat === "string" ? t.piszkozat : "",
    })
  } catch {
    // a broken stored value: start with an empty conversation
  }
}

/** Sign-out and account deletion: nothing of the conversation may stay for the next person. */
export function torles(): void {
  megszakit()
  belepveIrtak = false
  beszelgetes.legyen(URES)
  ir(TAROLO_KULCS, null)
  ablakNyitva.legyen(false)
}

/** A guest's limit does not hold for a signed-in visitor, however they signed in; the question waits in the field. */
function korlatFelold(): void {
  const a = beszelgetes.most()
  if (a.fuggo?.fazis !== "korlat" || vevoKorlatja(a.fuggo.ki)) return
  legyen({ ...a, fuggo: null, piszkozat: a.piszkozat || a.fuggo.kerdes })
}

/** Asked when the frame loads, and again at every opening: a sign-in, a sign-out or the admin's switch may have come between. */
export async function beallitasBetoltes(): Promise<void> {
  let uj: SutyerakBeallitas = { be: false, belepve: false }
  try {
    const valasz = await fetch(SUTYERAK_UT, { cache: "no-store" })
    if (valasz.ok) {
      const t = (await valasz.json()) as Partial<SutyerakBeallitas> | null
      uj = { be: t?.be === true, belepve: t?.belepve === true }
    }
  } catch {
    // no route or no network: the chat is off
  }
  // ONLY AN ANSWER WITH THE CHAT ON SAYS WHO IS THERE: a failed request, and a route that cannot reach the shop, both read
  // as "off, not signed in", and that must not delete anybody's conversation
  if (uj.be) {
    if (uj.belepve) {
      belepveIrtak = true
      korlatFelold()
    } else if (belepveIrtak) {
      // written while signed in, and now nobody is: the sign-out happened elsewhere (another tab, an expired session).
      // A question still on its way is that person's too.
      megszakit()
      belepveIrtak = false
      legyen(URES)
    }
  }
  beallitas.legyen(uj)
  if (!uj.be) ablakNyitva.legyen(false)
}

export function piszkozat(szoveg: string): void {
  legyen({ ...beszelgetes.most(), piszkozat: szoveg })
}

function megszakit(): void {
  if (!folyamatban) return
  folyamatban.idok.forEach((i) => window.clearTimeout(i))
  folyamatban.megszakito.abort()
  folyamatban = null
}

export const valaszraVar = (f: Fuggo | null): boolean =>
  f?.fazis === "var" || f?.fazis === "lassu"

/**
 * Sends one question. While one is in flight, a second is not sent (`false`).
 * `termek`: the HANDLE of the open product, never its name (the backend looks the name up).
 */
export function kuldes(kerdes: string, termek?: string): boolean {
  const szoveg = kerdes.trim()
  const elozo = beszelgetes.most()
  if (!szoveg || folyamatban || elozo.fuggo?.fazis === "korlat") return false

  const alap = { kerdes: szoveg, ...(termek ? { termek } : {}) }
  const megszakito = new AbortController()
  const ez: Keres = { megszakito, idok: [] }
  folyamatban = ez

  const lezar = (fazisra: () => void) => {
    // a stopped, timed-out or replaced question: its late answer changes nothing
    if (folyamatban !== ez) return
    ez.idok.forEach((i) => window.clearTimeout(i))
    folyamatban = null
    fazisra()
  }
  const hiba = () =>
    lezar(() =>
      legyen({
        ...beszelgetes.most(),
        fuggo: { ...alap, fazis: "hiba" },
      }),
    )

  ez.idok.push(
    window.setTimeout(() => {
      if (folyamatban === ez)
        legyen({
          ...beszelgetes.most(),
          fuggo: { ...alap, fazis: "lassu" },
        })
    }, LASSU_MS),
    window.setTimeout(() => {
      hiba()
      megszakito.abort()
    }, FELAD_MS),
  )

  legyen({
    ...elozo,
    fuggo: { ...alap, fazis: "var" },
    // a repeated or a quick question leaves what the visitor was typing
    piszkozat: elozo.piszkozat.trim() === szoveg ? "" : elozo.piszkozat,
  })

  void (async () => {
    let torzs: unknown = null
    try {
      const valasz = await fetch(SUTYERAK_UT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: megszakito.signal,
        body: JSON.stringify({
          ...alap,
          elozmeny: elozmenyKuldeshez(elozo.uzenetek),
        }),
      })
      torzs = await valasz.json()
    } catch {
      // an error page, a cut body or no network reads as `nem_elerheto` below
    }
    const v = valaszOlvas(torzs)
    if (v.allapot === "nem_elerheto") return hiba()
    lezar(() => {
      const most = beszelgetes.most()
      if (v.allapot === "kikapcsolva") {
        legyen({ ...most, fuggo: null, piszkozat: szoveg })
        beallitas.legyen({ be: false, belepve: false })
        ablakNyitva.legyen(false)
        return
      }
      if (v.allapot === "korlat") {
        // the text stays, so it can be sent again after signing in
        legyen({
          ...most,
          piszkozat: szoveg,
          fuggo: { ...alap, fazis: "korlat", ki: v.ki },
        })
        return
      }
      legyen({
        ...most,
        fuggo: null,
        uzenetek: [
          ...most.uzenetek,
          { ki: "vevo", szoveg, ...(termek ? { termek } : {}) },
          {
            ki: "sutyerak",
            szoveg: v.szoveg,
            kartyak: joKartyak(v.kartyak),
            kollega: v.kollega,
          },
        ],
      })
    })
  })()
  return true
}

/** The Stop button: the request is cancelled and the question goes back into the field. */
export function leallitas(): void {
  const a = beszelgetes.most()
  if (!valaszraVar(a.fuggo)) return
  megszakit()
  legyen({ ...a, fuggo: null, piszkozat: a.piszkozat || a.fuggo!.kerdes })
}

/** „Próbáld újra": the same question with the same content. */
export function ujra(): void {
  const f = beszelgetes.most().fuggo
  if (f?.fazis === "hiba") kuldes(f.kerdes, f.termek)
}

/** Leaving for the sign-in or the registration page: the limit box must not wait there for the return. */
export function korlatElengedese(): void {
  const a = beszelgetes.most()
  if (a.fuggo?.fazis === "korlat") legyen({ ...a, fuggo: null })
  ablakNyitva.legyen(false)
}

export function elrejtes(): void {
  rejtve.legyen(true)
  ir(REJTVE_KULCS, "1")
}

export function elohivas(): void {
  rejtve.legyen(false)
  ir(REJTVE_KULCS, null)
  ablakNyitva.legyen(true)
}

/** Tests only: the module keeps state between renders, so each test starts from nothing. */
export function alaphelyzet(): void {
  megszakit()
  belepveIrtak = false
  beszelgetes.legyen(URES)
  beallitas.legyen(null)
  rejtve.legyen(false)
  ablakNyitva.legyen(false)
}
