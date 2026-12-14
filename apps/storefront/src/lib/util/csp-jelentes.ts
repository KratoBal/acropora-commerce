import { rumLaptipus, type RumLaptipus } from "./rum"

/**
 * A CSP-JELENTESEK FOGADASANAK KOZOS SZABALYAI (barracuda eles elotti lista 4.2, 2026-12-14). A teljes CSP ma csak JELENTO modban fut (`biztonsagi-fejlecek.js`), es eddig nem volt
 * hova jelentenie: a serteseket csak a vevo bongeszojenek konzolja latta, tehat a Report-Only nem gyujtott adatot az ervenyesito szabalyhoz. Most a bongeszo ezen az uton
 * (`/api/csp-jelentes`) kuldi, a kirakat pedig EGY JSON sort ir a naplojaba (`{"csp":1,...}`), ahogy a RUM merest is (`lib/util/rum.ts`).
 *
 * KET ALAK, MERT A BONGESZOK MASKENT KULDIK: a regi `report-uri` (`application/csp-report`, egy `{"csp-report": {...}}` objektum, ezt Firefox es Safari kuldi) es a Reporting API
 * (`report-to`, `application/reports+json`, `[{type, body}]` tomb, ezt a Chrome). Mindketto ugyanarra a hat mezore szukul.
 *
 * AMI A NAPLOBA KERUL, ES AMI NEM (a RUM-mal azonos elv): az URL szemelyes vagy titkos adatot hordozhat (`/rendeles-fizetese/<token>`, `?code=...`), ezert
 *   - az oldal a RUM LAPTIPUSA (`termek`, `kosar`, ...), nem az utvonal;
 *   - a tiltott forras csak a KIALLITO (origin) vagy egy kulcsszo (`inline`, `eval`, `data`, `blob`, `self`), soha nem az utvonala vagy a lekerdezese;
 *   - a forrasfajl csak az origin; a sor- es oszlopszam szam.
 * A mezok hossza korlatos, az iranyelv neve szabalyos (`[a-z-]`); a torzs mas mezoi eldobodnak.
 */
export const CSP_MAX_BAJT = 4096

/**
 * A NAPLOSORKEZDET KORLATJA (barracuda 72034 a): a vegpont nyilvanos, egy hivas legfeljebb nyolc rovid sort ir, de a hivasok szamanak nem volt felso hatara, tehat valaki a naplot toltene.
 * PELDANYONKENT, percenkent legfeljebb `CSP_PERCENKENT` sor megy a naplora; fole CSENDBEN eldobjuk (a hivo 204-et kap, mint a sikerest: a jelentes forgalomnak nem szabad hibat visszaadnia,
 * es a CSP-hez elegendo a minta). Allapota a modul-szintu szamlalo; a tobb peldany a proxy dolga.
 */
export const CSP_PERCENKENT = 60

export function cspKeret(
  most: number = Date.now(),
  allapot: { perc: number; db: number } = cspAllapot,
  max: number = CSP_PERCENKENT,
): boolean {
  const perc = Math.floor(most / 60_000)
  if (allapot.perc !== perc) {
    allapot.perc = perc
    allapot.db = 0
  }
  if (allapot.db >= max) return false
  allapot.db += 1
  return true
}
const cspAllapot = { perc: 0, db: 0 }

export interface CspSor {
  /** a megsertett iranyelv (`script-src`, `img-src`, ...) */
  d: string
  /** a tiltott forras: origin vagy kulcsszo */
  b: string
  /** a forrasfajl origin-je, ha van */
  f: string | null
  /** az oldal tipusa */
  t: RumLaptipus
  /** a mod: `report` (Report-Only) vagy `enforce` */
  m: "report" | "enforce"
}

const KULCSSZAVAK = [
  "inline",
  "eval",
  "data",
  "blob",
  "self",
  "wasm-eval",
  "trusted-types-policy",
  "trusted-types-sink",
]

/** A tiltott forras: kulcsszo vagy origin; ami mas, `egyeb`. */
export function cspTiltottForras(nyers: unknown): string {
  if (typeof nyers !== "string" || nyers === "") return "egyeb"
  const kisbetus = nyers.trim().toLowerCase()
  if (KULCSSZAVAK.includes(kisbetus)) return kisbetus
  if (kisbetus === "about") return "about"
  try {
    const url = new URL(nyers)
    if (url.protocol === "data:" || url.protocol === "blob:")
      return url.protocol.slice(0, -1)
    return url.origin === "null" ? "egyeb" : url.origin.slice(0, 120)
  } catch {
    return "egyeb"
  }
}

function origin(nyers: unknown): string | null {
  if (typeof nyers !== "string" || nyers === "") return null
  try {
    const o = new URL(nyers).origin
    return o === "null" ? null : o.slice(0, 120)
  } catch {
    return null
  }
}

function laptipus(nyers: unknown): RumLaptipus {
  if (typeof nyers !== "string") return "egyeb"
  try {
    return rumLaptipus(new URL(nyers).pathname)
  } catch {
    return "egyeb"
  }
}

function sor(r: Record<string, unknown> | null | undefined): CspSor | null {
  if (!r || typeof r !== "object") return null
  const iranyelv =
    r["effectiveDirective"] ??
    r["effective-directive"] ??
    r["violatedDirective"] ??
    r["violated-directive"]
  if (typeof iranyelv !== "string") return null
  const d = iranyelv.trim().split(/\s+/)[0] ?? ""
  if (!/^[a-z-]{3,40}$/.test(d)) return null
  const mod = String(r["disposition"] ?? "report")
  return {
    d,
    b: cspTiltottForras(r["blockedURL"] ?? r["blocked-uri"]),
    f: origin(r["sourceFile"] ?? r["source-file"]),
    t: laptipus(r["documentURL"] ?? r["document-uri"]),
    m: mod === "enforce" ? "enforce" : "report",
  }
}

/**
 * A torzsbol a naplozhato sorok: a regi alak egy sor, a Reporting API legfeljebb nyolc. Semmi ervenyes nem talalhato: ures lista (a vegpont 400-at ad).
 */
export function ervenyesCspJelentes(nyers: unknown): CspSor[] {
  if (Array.isArray(nyers)) {
    return nyers
      .slice(0, 8)
      .flatMap((e) => {
        const bejegyzes = e as {
          type?: unknown
          body?: Record<string, unknown>
        } | null
        return bejegyzes && bejegyzes.type === "csp-violation"
          ? [sor(bejegyzes.body)]
          : []
      })
      .filter((s): s is CspSor => s !== null)
  }
  const regi = (nyers as { "csp-report"?: Record<string, unknown> } | null)?.[
    "csp-report"
  ]
  const egy = sor(regi)
  return egy ? [egy] : []
}
