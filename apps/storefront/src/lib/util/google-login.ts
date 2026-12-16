/**
 * A GOOGLE-BELEPES KIRAKAT-OLDALI SEGEDEI (card 28d69de0, 2. szelet; a backend szabalyai: acrobot 71895, barracuda 71906). Tiszta fuggvenyek: a Google visszahivasanak cime, a kezdeskor megjegyzett allapot (suti), a Google cimenek
 * ellenorzese, a backend allapotanak a vevo oldali nezete. A tobbi (a hivasok, a sutik) a `lib/data/google-login*.ts`-ben all.
 */

/** A szegmensek, amelyekre a Google OAuth kliensben visszahivasi cim van felvetel (`hu`, `en-hu`): masra nem inditunk belepest. */
export const GOOGLE_KOZEGEK = ["hu", "en-hu"] as const
export const googleKozegE = (kozeg: unknown): kozeg is "hu" | "en-hu" =>
  typeof kozeg === "string" &&
  (GOOGLE_KOZEGEK as readonly string[]).includes(kozeg)

/** A visszahivas cime: a bolt alapcime + a szegmens + a fix utvonal (a Google kliensben felvett cim, pontosan ez). */
export const googleVisszahivasCim = (alap: string, kozeg: string): string =>
  `${alap.replace(/\/+$/, "")}/${kozeg}/auth/google/callback`

/** `belepes`: a belepo oldal gombja (fiok nelkuli cimnel NEM hoz letre fiokot); `regisztracio`: a regisztracios oldal gombja (a vevo ott fogadja el az ASZF-et, a fiok letrejohet). */
export type GoogleMod = "belepes" | "regisztracio"
export const googleModE = (mod: unknown): mod is GoogleMod =>
  mod === "belepes" || mod === "regisztracio"

export const GOOGLE_ALLAPOT_SUTI = "_google_allapot"
/** A kezdes es a visszahivas kozotti ido, MASODPERCBEN: a Google bejelentkezo lapjan tolt idore bo, de rovid (a backend allapota is lejar). */
export const GOOGLE_ALLAPOT_MP = 600

export type GoogleAllapot = {
  state: string
  mod: GoogleMod
  kozeg: "hu" | "en-hu"
  /** a REGISZTRACIOS kor allapotaban kotelezo: az ASZF-jelolonegyzet kiderult a kezdesnel (barracuda 73650); belepesnel nincs */
  aszf?: true
}

export const googleAllapotSzoveg = (allapot: GoogleAllapot): string =>
  JSON.stringify(allapot)

/** A sutibol visszaolvasott allapot; barmi ervenytelen (hianyzo mezo, ismeretlen mod, idegen szegmens) `null`. */
export function googleAllapotOlvas(
  szoveg: string | undefined | null,
): GoogleAllapot | null {
  if (!szoveg) return null
  try {
    const j = JSON.parse(szoveg) as Record<string, unknown>
    if (
      typeof j.state === "string" &&
      /^[A-Za-z0-9._~-]{16,200}$/.test(j.state) &&
      googleModE(j.mod) &&
      googleKozegE(j.kozeg)
    ) {
      // a fiokot letrehozo kor allapota jelolesnelkul ervenytelen: ha egy kesobbi kezdo ut a modot jeloles nelkul allitana, a visszahivas itt is megfog
      if (j.mod === "regisztracio")
        return j.aszf === true
          ? { state: j.state, mod: j.mod, kozeg: j.kozeg, aszf: true }
          : null
      return { state: j.state, mod: j.mod, kozeg: j.kozeg }
    }
  } catch {
    // nem JSON
  }
  return null
}

/** A backend a Google bejelentkezo cimet adja (`location`); csak a Google sajat https cime mehet tovabb (a bongeszot nem iranyitjuk mashova). */
export function googleCim(location: unknown): string | null {
  if (typeof location !== "string") return null
  try {
    const u = new URL(location)
    return u.protocol === "https:" && u.hostname === "accounts.google.com"
      ? u.toString()
      : null
  } catch {
    return null
  }
}

/** A `state`, amit a backend a Google-cimbe tett (a visszahivasnal ezzel vetjuk ossze a bongeszo sutijet). */
export function googleCimAllapota(location: string): string | null {
  try {
    return new URL(location).searchParams.get("state")
  } catch {
    return null
  }
}

/**
 * A MEGEROSITO LINK TOKENJEBOL A CIM, CSAK MEGJELENITESRE (barracuda 73561: a link megnyitasa NEM kotheti ossze a fiokot, a level-ellenorzok maguk is megnyitjak a linket). A token `<torzs>.<alairas>`, a torzs base64url JSON, benne az `email`. Az
 * alairast ITT nem ellenorizzuk (nincs titok a kirakaton): a cimet csak kiirjuk a megerosito oldalon, a kotest a backend a POST-ra a token ellenorzese UTAN vegzi. Barmi nem alakhu: `null`.
 */
export function googleLinkCimzett(token: unknown): string | null {
  if (typeof token !== "string" || token.length > 2000) return null
  const [torzs, alairas, tobb] = token.split(".")
  if (!torzs || !alairas || tobb !== undefined) return null
  try {
    const email = (
      JSON.parse(Buffer.from(torzs, "base64url").toString("utf8")) as {
        email?: unknown
      }
    ).email
    return typeof email === "string" &&
      email.length <= 254 &&
      /^[^\s<>@]+@[^\s<>@]+$/.test(email)
      ? email
      : null
  } catch {
    return null
  }
}

/** A visszahivas lekerdezese: csak a `code`, `state` es a `error` szamit; a tobbi (a Google egyeb mezoi) nem megy tovabb a backendnek. */
export function googleVisszahivasParams(
  keres: URLSearchParams,
): { code: string; state: string } | { hiba: true } {
  if (keres.get("error")) return { hiba: true }
  const code = keres.get("code")
  const state = keres.get("state")
  return code && state ? { code, state } : { hiba: true }
}

/** Mit kap a vevo a belepo oldalon a folyamat vegen (`?google=`): a backend allapotabol. */
export type GoogleEredmeny =
  | "ok"
  | "nincs-fiok"
  | "level"
  | "nincs-level"
  | "osszekotve"
  | "ervenytelen"
  | "aszf"
  | "hiba"
export const GOOGLE_EREDMENYEK: readonly GoogleEredmeny[] = [
  "ok",
  "nincs-fiok",
  "level",
  "nincs-level",
  "osszekotve",
  "ervenytelen",
  "aszf",
  "hiba",
]
export const googleEredmenyE = (ertek: unknown): ertek is GoogleEredmeny =>
  typeof ertek === "string" &&
  (GOOGLE_EREDMENYEK as readonly string[]).includes(ertek)

/** A `/store/google-login/complete` allapota -> a vevo oldali kimenet (`ok`: be van lepve, a tobbi uzenet a belepo oldalon). */
export function googleKimenet(allapot: unknown): GoogleEredmeny {
  switch (allapot) {
    case "already":
    case "linked":
    case "created":
      return "ok"
    case "no_account":
      return "nincs-fiok"
    case "confirmation_sent":
      return "level"
    case "confirmation_unavailable":
      return "nincs-level"
    default:
      return "hiba"
  }
}

/** A HIBA LÉPÉSEINEK ZÁRT LISTÁJA: a naplóban és a visszairányítás címében (`?google=hiba&lepes=...`) is ez a név áll, semmi más. */
export const GOOGLE_LEPESEK = [
  "nincs-allapot-suti",
  "kozeg-elter",
  "google-hiba-parameter",
  "state-elter",
  "kod-csere",
  "complete",
  "token-frissites",
] as const
export type GoogleLepes = (typeof GOOGLE_LEPESEK)[number]

/**
 * A GOOGLE-REGISZTRACIO ELOTOLTESE (Balazs 2026-12-16 17:42, acrobot 75498): ha a Google-cimhez nincs fiok, a vevo NEM megy ujra a Google-hoz: a visszahivas utan a regisztracios nezet a Google
 * nevevel es cimevel elotoltve nyilik, a vevo atirhatja a nevet, bejeloli az ASZF-et, es a fiok a MAR MEGLEVO Google-azonossagra jon letre. Ehhez a visszahivas tokenjet egy ROVID eletu, httpOnly sutiben
 * tartjuk (a tokent az oldal sosem latja: az oldalnak csak a nev es a cim jut), es a lejarat utan a regi ut (Google-gomb + ASZF) all.
 */
export const GOOGLE_REGISZTRACIO_SUTI = "_google_regisztracio"
export const GOOGLE_REGISZTRACIO_MP = 600

export type GoogleRegisztracio = {
  /** a Google-azonossag tokenje (a `complete` hivashoz): httpOnly suti, az oldalnak nem jut el */
  token: string
  kozeg: "hu" | "en-hu"
  email: string
  first_name: string
  last_name: string
}

/** Az oldalnak jutó rész: a token nélkül. */
export type GoogleElotolt = Pick<
  GoogleRegisztracio,
  "email" | "first_name" | "last_name"
>

export const googleRegisztracioSzoveg = (r: GoogleRegisztracio): string =>
  JSON.stringify(r)

const NEV_MAX = 100
const szovegE = (ertek: unknown, max: number): ertek is string =>
  typeof ertek === "string" && ertek.length <= max

/** A sutibol visszaolvasott elotoltes; barmi ervenytelen (hianyzo mezo, alaktalan token vagy cim, idegen szegmens) `null`. */
export function googleRegisztracioOlvas(
  szoveg: string | undefined | null,
): GoogleRegisztracio | null {
  if (!szoveg) return null
  try {
    const j = JSON.parse(szoveg) as Record<string, unknown>
    if (
      typeof j.token === "string" &&
      /^[A-Za-z0-9._~+/=-]{20,4000}$/.test(j.token) &&
      googleKozegE(j.kozeg) &&
      typeof j.email === "string" &&
      /^[^\s@]{1,100}@[^\s@]{1,200}$/.test(j.email) &&
      szovegE(j.first_name, NEV_MAX) &&
      szovegE(j.last_name, NEV_MAX)
    ) {
      return {
        token: j.token,
        kozeg: j.kozeg,
        email: j.email,
        first_name: j.first_name,
        last_name: j.last_name,
      }
    }
  } catch {
    // nem JSON
  }
  return null
}

/** A backend `no_account` valaszanak profilja -> az elotoltes adatai; alaktalan profil `null` (akkor a regi ut all). */
export function googleProfil(
  profil: unknown,
): Pick<GoogleRegisztracio, "email" | "first_name" | "last_name"> | null {
  if (!profil || typeof profil !== "object") return null
  const p = profil as Record<string, unknown>
  const nev = (v: unknown) =>
    typeof v === "string" ? v.trim().slice(0, NEV_MAX) : ""
  if (
    typeof p.email !== "string" ||
    !/^[^\s@]{1,100}@[^\s@]{1,200}$/.test(p.email)
  )
    return null
  return {
    email: p.email,
    first_name: nev(p.first_name),
    last_name: nev(p.last_name),
  }
}

/** A regisztracios urlap nevmezoi: a kozepso szokozoket nem bantjuk, a ket szelet igen; ures vagy tul hosszu nev nem megy tovabb. */
export function googleNevek(
  urlap: Pick<FormData, "get">,
): { first_name: string; last_name: string } | null {
  const tiszta = (mezo: string) => {
    const v = urlap.get(mezo)
    return typeof v === "string" ? v.trim() : ""
  }
  const first_name = tiszta("first_name")
  const last_name = tiszta("last_name")
  if (!first_name || !last_name) return null
  if (first_name.length > NEV_MAX || last_name.length > NEV_MAX) return null
  return { first_name, last_name }
}
