/**
 * SUTYERAK: A BONGESZO ES A KIRAKAT UTVONALA KOZTI SZERZODES (kartya 99a83bee, `POST /api/sutyerak`, `GET /api/sutyerak`).
 *
 * EGY FORRAS: az ablak (kliens) es az utvonal (szerver) is ebbol a fajlbol veszi a mezoket. A szoveges leiras, allapotonkent a kepernyotervvel:
 * `agents/nautilus/tervek/webshop-chat-szerzodes.md`.
 *
 * MIERT UTVONAL, ES NEM SZERVER-AKCIO: a Next a szerver-akciokat egymas utan futtatja, tehat a Kosarba gomb megvarna Sutyerak valaszat.
 *
 * A BESZELGETES A BONGESZOFULBEN ALL (`sessionStorage`): minden kerdes viszi magaval az elozmenyt. A VENDEGET a szerver nem orzi, ezt az igeretet olvassa az ablak tetejen; a
 * BELEPETT VEVO megvalaszolt kerdesei megmaradnak, `GET /api/sutyerak/beszelgetesek` sorolja fel, a `/<id>` nyitja meg.
 */
export const SUTYERAK_UT = "/api/sutyerak"
export const SUTYERAK_KORABBI_UT = "/api/sutyerak/beszelgetesek"

/** Egy kerdes leghosszabb szovege: ennyit enged a mezo, ennel hosszabbat az utvonal elutasit. */
export const KERDES_MAX = 1000
/** Ennyi korabbi uzenet megy a kerdessel; a regebbi az ablakban latszik, de Sutyerak mar nem latja. */
export const ELOZMENY_MAX = 20
/** Egy korabbi uzenet leghosszabb szovege (a hosszabbat `elozmenyKuldeshez` levagja). */
export const UZENET_MAX = 4000
export const HANDLE_MAX = 200
export const KARTYA_MAX = 3

/**
 * MEDDIG VAR AZ ABLAK. A valasz szokasosan 6-8 masodperc. `LASSU_MS` utan a varakozas szovege valt (a kerdes el), `FELAD_MS` utan az ablak megszakitja a kerest,
 * es ugy viselkedik, mint a `nem_elerheto` allapotnal. A szerver ennel elobb feladja, tehat ez csak a megszakadt kapcsolatot fogja meg.
 */
export const LASSU_MS = 12_000
export const FELAD_MS = 60_000

export type SutyerakUzenet = {
  ki: "vevo" | "sutyerak"
  szoveg: string
  /** Annak a termeknek a handle-je, amelynek a lapjan a vevo ezt irta. */
  termek?: string
}

export type SutyerakKerdes = {
  kerdes: string
  /** A korabbi uzenetek, a legregebbi elol, a mostani kerdes NELKUL. Az elso kerdesnel ures. */
  elozmeny: SutyerakUzenet[]
  /** A most nyitott termeklap handle-je (a nevet a hatter olvassa ki, mert az a modell utasitasai koze kerul); mas lapon hianyzik. */
  termek?: string
  /** Belepett vevonel: melyik megorzott beszelgetest folytatja (az elozo valasz `beszelgetes` mezoje, vagy a listabol megnyitott). Ujnal hianyzik. */
  beszelgetes?: string
}

/** Egy korabbi beszelgetes a listaban: az elso kerdese, es az utolso kerdes ideje (ISO). */
export type SutyerakBeszelgetes = { id: string; cim: string; mikor: string }

/** Egy termek, amirol a valasz szol. Az ar es a rendelhetoseg a BOLTE, nem az AI mondja. */
export type SutyerakKartya = {
  handle: string
  nev: string
  kep: string | null
  /** Forintban, afaval; `eredeti` csak akcional (az athuzott ar). `null`: nincs ara, vagy a valtozatai ara kulonbozik: a kartya nem ir arat. */
  ar: { most: number; eredeti: number | null } | null
  rendelheto: boolean
}

export type SutyerakValasz =
  | {
      allapot: "valasz"
      /** Egyszeru szoveg, sortoresekkel es `**vastag**` reszekkel. HTML SOHA: szovegkent kell kirajzolni. */
      szoveg: string
      /** Legfeljebb harom, a valasz sorrendjeben. */
      kartyak: SutyerakKartya[]
      /** A valasz a kollegakhoz kuld (nem tudja biztosan): az elerhetosegek doboza a valasz ala kerul. */
      kollega: boolean
      /** Ennyi kerdese maradt a vevonek a kereteben. A kepernyotervben nem latszik. */
      hatralevo: number
      /** A megorzott beszelgetes azonositoja: a kovetkezo kerdessel vissza kell kuldeni. `null`: vendeg, vagy nem sikerult megorizni. */
      beszelgetes: string | null
    }
  | {
      allapot: "korlat"
      /**
       * `vendeg`: ez a vendeg elerte a keretet. `mindenki`: a vendegek kozos napi kerete fogyott el, ez a vendeg keveset kerdezett.
       * `vevo`: a belepett vevo napi kerete fogyott el, neki regisztraciot ajanlani ertelmetlen.
       */
      ki: "vendeg" | "mindenki" | "vevo"
    }
  /** Az AI vagy a bolt nem valaszolt. A kerdes NEM fogyott el a keretbol, ujra kuldheto. */
  | { allapot: "nem_elerheto" }
  /** Az adminban kikapcsoltak, miota a lap betoltott: az ablak bezarul, a figura eltunik. */
  | { allapot: "kikapcsolva" }

/** `GET /api/sutyerak`: betolteskor egyszer. `be: false`: se figura, se lablec-hivatkozas. */
export type SutyerakBeallitas = { be: boolean; belepve: boolean }

const objektum = (ertek: unknown): Record<string, unknown> | null =>
  typeof ertek === "object" && ertek !== null && !Array.isArray(ertek)
    ? (ertek as Record<string, unknown>)
    : null

/** Az ablak egy hibas kartyan ne torjon el: ami nev vagy cim nelkul jon, kimarad; harom utan vege. */
const kartyakOlvas = (ertek: unknown): SutyerakKartya[] =>
  (Array.isArray(ertek) ? ertek : [])
    .filter((nyers): nyers is SutyerakKartya => {
      const kartya = objektum(nyers)
      return (
        typeof kartya?.handle === "string" &&
        kartya.handle !== "" &&
        typeof kartya.nev === "string" &&
        kartya.nev !== ""
      )
    })
    .slice(0, KARTYA_MAX)

/** Vagas ugy, hogy egy ketteszelt hangulatjel fele ne maradjon a vegen. */
const vag = (szoveg: string, hossz: number): string =>
  szoveg.slice(0, hossz).replace(/[\uD800-\uDBFF]$/, "")

/**
 * AZ UTVONAL VALASZA, OLVASVA. Barmi, ami nem a szerzodes alakja (hibaoldal, felbeszakadt torzs, ismeretlen allapot), `nem_elerheto`: az ablaknak igy nincs
 * otodik esete, es sosem ir ki technikai hibat a vevonek.
 */
export function valaszOlvas(torzs: unknown): SutyerakValasz {
  const v = objektum(torzs)
  if (v?.allapot === "kikapcsolva") return { allapot: "kikapcsolva" }
  if (
    v?.allapot === "korlat" &&
    (v.ki === "vendeg" || v.ki === "mindenki" || v.ki === "vevo")
  )
    return { allapot: "korlat", ki: v.ki }
  if (
    v?.allapot === "valasz" &&
    typeof v.szoveg === "string" &&
    v.szoveg.trim()
  )
    return {
      allapot: "valasz",
      szoveg: v.szoveg,
      kartyak: kartyakOlvas(v.kartyak),
      kollega: v.kollega === true,
      hatralevo: typeof v.hatralevo === "number" ? v.hatralevo : 0,
      beszelgetes: typeof v.beszelgetes === "string" ? v.beszelgetes : null,
    }
  return { allapot: "nem_elerheto" }
}

/** A beszelgetesbol az, ami a kovetkezo kerdessel elmegy: az utolso `ELOZMENY_MAX` uzenet, mindegyik a megengedett hosszra vagva. Az ures uzenet
 * kimarad: az utvonal az egesz kerdest visszautasitana miatta, es minden kesobbit is. */
export const elozmenyKuldeshez = (
  uzenetek: readonly SutyerakUzenet[],
): SutyerakUzenet[] =>
  uzenetek
    .filter(({ szoveg }) => szoveg.trim())
    .slice(-ELOZMENY_MAX)
    .map(({ ki, szoveg, termek }) => ({
      ki,
      szoveg: vag(szoveg.trimStart(), UZENET_MAX),
      ...(termek ? { termek: vag(termek, HANDLE_MAX) } : {}),
    }))

/** A keres, ellenorizve; `null`: hibas alak, az utvonal 400-at ad. A vevo szoveget a hiba nem ismetli meg. */
export function kerdesOlvas(torzs: unknown): SutyerakKerdes | null {
  const k = objektum(torzs)
  const azonositoJo = (t: unknown): t is string | undefined =>
    t === undefined || (typeof t === "string" && t.length <= HANDLE_MAX)
  if (
    typeof k?.kerdes !== "string" ||
    !k.kerdes.trim() ||
    k.kerdes.length > KERDES_MAX ||
    !azonositoJo(k.termek) ||
    !azonositoJo(k.beszelgetes) ||
    !Array.isArray(k.elozmeny) ||
    k.elozmeny.length > ELOZMENY_MAX
  )
    return null
  const elozmeny: SutyerakUzenet[] = []
  for (const nyers of k.elozmeny) {
    const u = objektum(nyers)
    if (
      (u?.ki !== "vevo" && u?.ki !== "sutyerak") ||
      typeof u.szoveg !== "string" ||
      !u.szoveg.trim() ||
      u.szoveg.length > UZENET_MAX ||
      !azonositoJo(u.termek)
    )
      return null
    elozmeny.push({
      ki: u.ki,
      szoveg: u.szoveg,
      ...(u.termek?.trim() ? { termek: u.termek.trim() } : {}),
    })
  }
  return {
    kerdes: k.kerdes.trim(),
    elozmeny,
    ...(k.termek?.trim() ? { termek: k.termek.trim() } : {}),
    ...(k.beszelgetes ? { beszelgetes: k.beszelgetes } : {}),
  }
}
