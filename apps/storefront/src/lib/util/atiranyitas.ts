/**
 * A RÉGI CÍMEK 301-E (SEO P0 PR 7c). A lista gazdája az OS (`UrlRedirect`, PR
 * 6), a backend `GET /store/redirects` adja (PR 7a), és a middleware az
 * országkód-átirányítás ELŐTT nézi meg, hogy a régi UNAS-cím (`/Pumpa`, ország
 * nélkül) egyetlen 301-gyel érjen célba, 307 → 301 lánc nélkül.
 *
 * A KULCS UGYANAZ A NORMALIZÁLÁS, MINT AZ OS-BEN (`redirect-path.ts`):
 * percent-dekódolt, NFC, záró `/` nélkül, és kisbetűs (a lista kulcsa a
 * kisbetűs forrás). A query nem része a kulcsnak.
 */
export function atiranyitasKulcs(pathname: string): string | null {
  let ut = pathname
  try {
    ut = decodeURIComponent(ut)
  } catch {
    // egy hibás percent-kód nyersen marad, ahogy az OS-ben
  }
  ut = ut.normalize("NFC")
  if (/[\s\u0000-\u001f\u007f]/.test(ut)) return null
  if (!ut.startsWith("/")) ut = `/${ut}`
  while (ut.length > 1 && ut.endsWith("/")) ut = ut.slice(0, -1)
  return ut.toLowerCase()
}

export type AtiranyitasCel = { cel: string; statusz: number }

/** A 301 böngésző-tárolása (D1, acrobot 27850): egy hibás szabály egy napon belül javul. */
export const ATIRANYITAS_CACHE_CONTROL = "public, max-age=86400"

/**
 * A MEGSZŰNT RÉGI CÍM (410, d707cf5f A9): a termékének nincs lapja, és a márkájának
 * sincs. A cél a forrás maga, nem követjük. A törzs a vevőnek szól, aki egy régi
 * linkről érkezik: egy üres 410 a böngészőben üres lap lenne.
 */
export const MEGSZUNT_STATUSZ = 410

export const MEGSZUNT_LAP_HTML =
  '<!doctype html><html lang="hu"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  "<title>Ez a lap megszűnt</title></head><body>" +
  "<h1>Ez a lap megszűnt</h1>" +
  "<p>A keresett termék már nem érhető el a webshopban.</p>" +
  '<p><a href="/hu">Tovább a webshopba</a></p></body></html>'

const ELETTARTAM_MS = 300_000
/**
 * Egy sikertelen betöltés után ennyi ideig nem próbálja újra (nem terheli a
 * backendet). 5 mp, nem 30: a teszt kirakaton a telepítés utáni első kérések
 * kimaradtak (egy hideg első betöltés), és 30 mp-ig minden régi cím a mai úton
 * ment (mérve 2026-10-08, `pr7c-meres-2026-10-08.md`).
 */
const HIBA_UTAN_MS = 5_000
/**
 * A lekérés időkorlátja. Egy lógó (nem dobó) backend nélküle minden oldalkérést
 * megállítana, és a hiba utáni visszatartás sem állna be (barracuda, #534 1.).
 */
const IDOKORLAT_MS = 2_000

type Allapot = { lista: Map<string, AtiranyitasCel>; ervenyes: number } | null
let allapot: Allapot = null
/** A folyamatban lévő betöltés: lejáratkor a párhuzamos kérések EGY lekérést várnak. */
let folyamatban: Promise<Map<string, AtiranyitasCel>> | null = null

/** Csak a teszteknek: a modul-szintű lista ürítése. */
export function atiranyitasListaUrites() {
  allapot = null
  folyamatban = null
}

/**
 * A LISTA, MEMÓRIÁBAN. Kérésenként nincs backend-hívás, csak egy Map-keresés.
 *
 * A FRISSÜLÉS HATÁRA PÉLDÁNYONKÉNT 300 MÁSODPERC. A backend írásakor a
 * `redirects` címke a Next adat-gyorsítótárát üríti, de ezt a modul-szintű
 * listát NEM: egy futó példány a saját listáját az élettartam végéig tartja
 * (barracuda, #534 2.).
 *
 * AZ ELSŐ KÉRÉS ÉS A HIBA: ha a betöltés nem sikerül (hiba, rossz státusz vagy
 * 2 másodperces időtúllépés), a lista üres marad, tehát NINCS átirányítás, és a
 * kérés a mai úton megy tovább. Egy hibás 301-et a böngésző eltárol; egy
 * kimaradt átirányítás a következő kérésnél pótlódik.
 */
export async function atiranyitasLista(
  backend: string,
  publishableKey: string,
  most = Date.now(),
): Promise<Map<string, AtiranyitasCel>> {
  if (allapot && most < allapot.ervenyes) return allapot.lista
  folyamatban ??= betolt(backend, publishableKey, most).finally(() => {
    folyamatban = null
  })
  return folyamatban
}

async function betolt(
  backend: string,
  publishableKey: string,
  most: number,
): Promise<Map<string, AtiranyitasCel>> {
  try {
    const valasz = await fetch(`${backend}/store/redirects`, {
      headers: { "x-publishable-api-key": publishableKey },
      next: { revalidate: ELETTARTAM_MS / 1000, tags: ["redirects"] },
      signal: AbortSignal.timeout(IDOKORLAT_MS),
    })
    if (!valasz.ok) throw new Error(`HTTP ${valasz.status}`)
    const { redirects } = (await valasz.json()) as {
      redirects?: [string, string, number][]
    }
    const lista = new Map<string, AtiranyitasCel>()
    for (const [forras, cel, statusz] of redirects ?? [])
      lista.set(forras, { cel, statusz })
    allapot = { lista, ervenyes: most + ELETTARTAM_MS }
  } catch {
    allapot = {
      lista: allapot?.lista ?? new Map(),
      ervenyes: most + HIBA_UTAN_MS,
    }
  }
  return allapot.lista
}

/**
 * A RÉGI TERMÉKCÍM A CIKKSZÁMA SZERINT (acrobot 77038, 77039). A régi bolt a `/spd/<cikkszám>/<bármi>` címet a cikkszámra szolgálta
 * ki, a szöveges rész csak dísz volt: egy termék régebbi nevű címe is működött. A lista viszont a régi bolt MAI címét tartja
 * (`/spd/pseudanthias_squamim/pseudanthias-squamipinnis-lyrafarku-anthias-m`), így egy régebbi címre (egy saját leírásban és a
 * keresőkben, fórumokon maradt linkekben) 404 jött. Mérve 2026-12-21: 1 ilyen link a 1498 termékleírásban.
 *
 * HA A PONTOS CÍM NINCS A LISTÁBAN, a `/spd/<cikkszám>/` előtagú sorok döntenek: ha mind UGYANARRA a célra mutatnak, az a cél;
 * ha nincs ilyen sor, vagy két különböző célra mutatnak, a mai viselkedés marad (nincs átirányítás), mert nem tudjuk, melyik az
 * igazi. Új adatforrás nincs: a cikkszám-index a listából épül, egyszer listánként.
 */
const SPD_RX = /^\/spd\/([^/]+)(?:\/.*)?$/
const cikkszamIndex = new WeakMap<
  Map<string, AtiranyitasCel>,
  Map<string, AtiranyitasCel | null>
>()

function cikkszamSzerint(
  lista: Map<string, AtiranyitasCel>,
  kulcs: string,
): AtiranyitasCel | null {
  const cikkszam = SPD_RX.exec(kulcs)?.[1]
  if (!cikkszam) return null
  let index = cikkszamIndex.get(lista)
  if (!index) {
    index = new Map()
    // forEach, not for..of: the storefront compiles to a target where a Map cannot be iterated with for..of (TS2802)
    const ujIndex = index
    lista.forEach((cel, forras) => {
      const c = SPD_RX.exec(forras)?.[1]
      if (!c) return
      const eddigi = ujIndex.get(c)
      // null: a cikkszám két különböző célra mutat, nem döntünk
      if (eddigi === undefined) ujIndex.set(c, cel)
      else if (
        eddigi !== null &&
        (eddigi.cel !== cel.cel || eddigi.statusz !== cel.statusz)
      )
        ujIndex.set(c, null)
    })
    cikkszamIndex.set(lista, index)
  }
  return index.get(cikkszam) ?? null
}

export function atiranyitasCelja(
  lista: Map<string, AtiranyitasCel>,
  pathname: string,
): AtiranyitasCel | null {
  const kulcs = atiranyitasKulcs(pathname)
  if (!kulcs) return null
  return lista.get(kulcs) ?? cikkszamSzerint(lista, kulcs)
}
