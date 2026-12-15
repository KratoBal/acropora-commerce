import { STORE_NAME } from "@lib/store"

/**
 * A TERMEKOLDAL CIME ES META LEIRASA (Korall spec v2: `agents/korall/output/seo-meta-szabaly-kirakat-2026-12-15.md`; referencia: `akil-pilot/seo-meta-szabaly.cjs`; acrobot 73665; barracuda 73660 het lelete).
 * Tiszta fuggvenyek, a teszt kirakat termekoldalara. Merve (89 keszleten levo termek): a cim 75, a leiras 67 esetben hosszabb volt a limitnel, 7 elo allat leirasa a gondozasi tablazat szovege volt.
 *
 * MI VALTOZIK: a CIM a nevbol rovidul ugy, hogy a teljes cim legfeljebb 60 karakter; a LEIRAS teljes mondatokbol all 155-ig, az elo allat (gondozasi tablazat) leirasa kulon mondat, a tablazat szovege nem kerul bele.
 * MI NEM: a kezi `seo_title` NYER, es NEM vagjuk (acrobot 73665; egy teszt jelzi, ha 60 fole megy: `keziCimTulHosszu`); a kezi `seo_description` is nyer (a lanc azt teszi elore, a szabaly nem nyul hozza);
 * a termek sajat cikkszama nem kerul a cimbe.
 */
export const CIM_MAX = 60
export const LEIRAS_MAX = 155
const VEGE = ` | ${STORE_NAME}`
/** A nev keretei: a teljes cim 60-ig, a bolt neve es az elvalaszto levonva. */
export const NEV_KERET = CIM_MAX - VEGE.length

const dekodol = (s: string): string =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
/** Egy szokozre vonva, a ket vegen vagva. */
const sp = (s: string | null | undefined): string =>
  String(s ?? "")
    .replace(/[\s ]+/g, " ")
    .trim()
/** A taget a nevbol kiszedjuk (barracuda 73660/5): a cimsorba csak szoveg kerulhet. Az entitast a tagek utan dekodoljuk, a dekodolt szoveget is tisztitjuk. */
const nevTisztit = (nev: string | null | undefined): string =>
  sp(
    dekodol(String(nev ?? "").replace(/<[^>]*>/g, " ")).replace(
      /<\/?[a-z][^>]*>/gi,
      " ",
    ),
  )

const MENNYISEG =
  /(?:\d+(?:[.,]\d+)?\s*(?:x|\*|×)\s*)?\d+(?:[.,]\d+)?\s*(?:ml|l|liter|literes|g|kg|db|W|watt|cm|mm)(?![A-Za-zÀ-ɏ/])/i
const KOTOSZO = /(?:\s|^)(?:a|az|és|vagy|-|\/|,|\()$/i
const kisKezdo = (s: string): string =>
  s.length > 1 && s[0] === s[0]!.toUpperCase() && s[1] === s[1]!.toLowerCase()
    ? s[0]!.toLowerCase() + s.slice(1)
    : s
const nagyKezdo = (s: string): string =>
  s ? s[0]!.toUpperCase() + s.slice(1) : s

/** Szohataron vagas; ha a vagashelyen felbevagnank egy helyettesito part (emoji), a magany fele is lemarad (barracuda 73660/7). */
function szoVag(s: string, max: number): string {
  if (s.length <= max) return s
  const darab = s.slice(0, max + 1)
  const i = darab.lastIndexOf(" ")
  let vagott = i > max / 2 ? darab.slice(0, i) : s.slice(0, max)
  const utolso = vagott.charCodeAt(vagott.length - 1)
  if (utolso >= 0xd800 && utolso <= 0xdbff) vagott = vagott.slice(0, -1)
  vagott = vagott.replace(/[\s,;:\-/(]+$/, "")
  while (KOTOSZO.test(vagott)) vagott = vagott.replace(KOTOSZO, "").trimEnd()
  return vagott
}

/** A rovidtett nev (a cim `| Acropora` nelkuli resze): `NEV_KERET` karakterig. Ures nev: ures. */
export function termekFejNev(nev: string | null | undefined): string {
  let n = nevTisztit(nev)
  if (n.length <= NEV_KERET) return n
  // 1. elo allat: "Latin nev (magyar nev / mas nev)" -> "Latin nev, magyar nev"
  const m = /^([A-Z][a-z]+ [a-z]+(?: sp\.)?)\s*\(([^)]+)\)\s*$/.exec(n)
  if (m) {
    const hu = kisKezdo(sp(m[2]!.split(/[/,]/)[0]))
    const t = `${m[1]}, ${hu}`
    if (t.length <= NEV_KERET) return t
    n = t
  }
  // 2. a " - " utani farok, a zarojeles reszek es az ismetlodo szavak (a masodik "Triton") elmaradnak
  // az UTOLSO mennyiseg a nevben
  const mennyisegek = new RegExp(MENNYISEG.source, "gi")
  let mennyiseg = ""
  for (let t = mennyisegek.exec(n); t; t = mennyisegek.exec(n)) mennyiseg = t[0]
  const kotojel = n.indexOf(" - ")
  let fej = kotojel > 0 ? n.slice(0, kotojel) : n
  fej = sp(fej.replace(/\([^)]*\)/g, " "))
  const lattam = new Set<string>()
  fej = fej
    .split(" ")
    .filter((w) => {
      const k = w.toLowerCase()
      if (k.length >= 4 && /^[A-Za-zÀ-ɏ]+$/.test(k) && lattam.has(k))
        return false
      lattam.add(k)
      return true
    })
    .join(" ")
  // csupa zarojeles / farkas nev: a fej ures lenne, a cim a nev szohataros vagasa (barracuda 73660/3)
  if (!fej) return szoVag(n, NEV_KERET)
  if (fej.length <= NEV_KERET) return fej
  // 3. szohataros vagas; ha a vagas a mennyiseget (250ml, 4x5000ml) elvinne, az a cim vegere kerul
  const egyszeru = szoVag(fej, NEV_KERET)
  if (!mennyiseg || egyszeru.toLowerCase().includes(mennyiseg.toLowerCase()))
    return egyszeru
  const marad = sp(fej.replace(mennyiseg, ""))
  return `${szoVag(marad, NEV_KERET - mennyiseg.length - 1)} ${mennyiseg}`
}

/** Egy kezi `seo_title`, ha van: ures vagy nem szoveg `null`. */
const keziCim = (metadata?: Record<string, unknown> | null): string | null => {
  const k = metadata?.seo_title
  return typeof k === "string" && sp(k) ? sp(k) : null
}

/**
 * A termekoldal teljes cime. A kezi `seo_title` nyer, VAGAS NELKUL (acrobot 73665); egyebkent "{rovidtett nev} | Acropora"; ures nevnel csak a bolt neve (barracuda 73660/2).
 */
export function termekCim(termek: {
  title?: string | null
  metadata?: Record<string, unknown> | null
}): string {
  const kezi = keziCim(termek.metadata)
  if (kezi) return kezi
  const fej = termekFejNev(termek.title)
  return fej ? `${fej}${VEGE}` : STORE_NAME
}

/** Igaz, ha a termek KEZI cime 60 karakter fole megy: ezt a vagas nelkuli szabaly nem javitja, tehat jelezni kell (acrobot 73665). */
export const keziCimTulHosszu = (
  metadata?: Record<string, unknown> | null,
): boolean => (keziCim(metadata)?.length ?? 0) > CIM_MAX

// ---- a leiras ----

function szovegbol(html: string): string {
  return sp(
    dekodol(
      html
        .replace(/<meta[^>]*>/gi, " ")
        .replace(/<\/(p|div|h\d|li|tr)>/gi, ". ")
        .replace(/<br\s*\/?>/gi, ". ")
        .replace(/<\/(td|th)>/gi, " ")
        .replace(/<[^>]+>/g, " "),
    ),
  )
}

/** A gondozasi tablazat sorai (a cella szovege, a cimke kisbetus, a kettospont nelkul). */
function gondozasiTabla(html: string): Record<string, string> {
  const sorok: Record<string, string> = {}
  const sorRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi
  for (let r = sorRe.exec(html); r; r = sorRe.exec(html)) {
    const cellak: string[] = []
    const cellaRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi
    for (let c = cellaRe.exec(r[1]!); c; c = cellaRe.exec(r[1]!))
      cellak.push(sp(dekodol(c[1]!.replace(/<[^>]+>/g, " "))))
    if (cellak.length >= 2 && cellak[0])
      sorok[cellak[0].replace(/:$/, "").toLowerCase()] = cellak[1]!
  }
  return sorok
}

const elsoMondat = (s: string): string => {
  const t = sp(s)
  const m = /^(.+?[.!?])(?:\s|$)/.exec(t)
  return (m ? m[1]! : t).replace(/[.!?]*$/, ".")
}

const ROVIDITES = [
  "stb.",
  "kb.",
  "pl.",
  "ún.",
  "ill.",
  "db.",
  "min.",
  "max.",
  "ca.",
  "vö.",
  "ver.",
]
const vedd = (s: string): string =>
  ROVIDITES.reduce((a, w) => a.split(w).join(`${w.slice(0, -1)}\u0001`), s)
const old = (s: string): string => s.replace(/\u0001/g, ".")

/**
 * A meta leiras a rovid leiras HTML-jebol (`unas_short_description`), `null`, ha nincs belole szoveg (a hivo kovetkezo forrasa marad). `fejNev` a cim `| Acropora` nelkul; `szemelyes` a "csak szemelyes atvetel" mondat a lap nyelven.
 */
export function termekMetaLeiras(
  rovidHtml: string | null | undefined,
  fejNev: string,
  szemelyes: string,
): string | null {
  const html = String(rovidHtml ?? "")
  const tabla = gondozasiTabla(html)
  // elo allat: a tablazat NEM a leiras. A feltetel a SOR megleten all, nem az erteken (barracuda 73660/6): ures latin nevnel a magyar nev a lead
  if ("tudományos név" in tabla) {
    const hu = nagyKezdo(sp((tabla["magyar neve"] ?? "").split(/[/,]/)[0]))
    const la = tabla["tudományos név"] ?? ""
    const gondozas = tabla["tartása"] ? elsoMondat(tabla["tartása"]) : ""
    const lead =
      hu && la
        ? `${hu} (${la}):`
        : hu || la
          ? `${hu || la}:`
          : fejNev
            ? `${fejNev}:`
            : ""
    const torzs = gondozas ? ` ${kisKezdo(gondozas)}` : ""
    const teljes = sp(`${lead}${torzs} ${szemelyes}`)
    if (teljes.length <= LEIRAS_MAX) return teljes
    const rovid = sp(`${lead}${torzs}`)
    return rovid.length <= LEIRAS_MAX
      ? rovid
      : `${szoVag(rovid, LEIRAS_MAX - 1)}…`
  }
  let s = szovegbol(html)
    .replace(/([.!?])(?:\s*\.)+/g, "$1")
    .replace(/\s+\./g, ".")
    // "OEP 1200:." (blokkveg a kettospont utan): a pont elmarad (barracuda 73660/1)
    .replace(/:\s*\.(?![.\d])/g, ":")
  // a csupa nagybetus cimke ("OSSZETEVOK:") kisbetusre, a kettospont utani szokoz megmarad (barracuda 73660/4)
  s = s.replace(
    /(^|[^A-Za-zÀ-ɏ])([A-ZÁÉÍÓÖŐÚÜŰ]{3,}(?: [A-ZÁÉÍÓÖŐÚÜŰ]{3,})*):\s*\.?/g,
    (_, elo: string, w: string) => `${elo}${nagyKezdo(w.toLowerCase())}: `,
  )
  s = sp(s.replace(/^[.\s]+/, ""))
  if (!s) return null
  // ha a szoveg nem nevezi a termeket (a marka az elso szo), a leiras a rovidtett nevvel kezdodik
  const elsoSzo = fejNev.split(" ")[0]!.toLowerCase()
  const elotag =
    fejNev && !s.toLowerCase().includes(elsoSzo) ? `${fejNev}. ` : ""
  const mondatok = (
    vedd(s).match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [vedd(s)]
  ).map((x) => sp(old(x)))
  let ki = elotag.trim()
  let hozzaadva = 0
  for (const m of mondatok) {
    const jelolt = ki ? `${ki} ${m}` : m
    if (jelolt.length > LEIRAS_MAX) break
    ki = jelolt
    hozzaadva++
  }
  if (!hozzaadva)
    return `${elotag}${szoVag(mondatok[0] ?? s, LEIRAS_MAX - elotag.length - 1)}…`
  // a 100 karakternel rovidebb eredmeny a kovetkezo mondat elejevel egeszul ki (szohataron, "…"), ha legalabb 40 karakter hely marad
  if (ki.length < 100 && hozzaadva < mondatok.length) {
    const hely = LEIRAS_MAX - ki.length - 2
    if (hely >= 40) ki = `${ki} ${szoVag(mondatok[hozzaadva]!, hely)}…`
  }
  return ki
}
