import type { HeroDia } from "@modules/kezdolap/tartalom"

/**
 * AZ A V2 FELSO CAROUSEL TARTALMA A MEGLEVO HERO-DIAKBOL (card e9517f61; acrobot 71474: a 10-20-i kezdolap hero-diai, OS-szerkeszto es vetites mar van, nem uj mezo). Egy dia = egy csempe;
 * az oldal HAROM csempe egyutt valt. A harom hely: az elso a NAGY, a masodik es a harmadik a kicsi.
 *
 * GORDULO ABLAK, NEM CSONKOLT CSOPORT: ha n >= 4 dia van, az i. oldal a diak i, i+1, i+2 (korbe-korbe), tehat minden dia sorra a nagy helyre kerul, egy dia sem marad ki, es soha nem all ures hely
 * (a hero legfeljebb 5 diat enged, es az 5 nem osztodik hárommal). 3 diaval egy oldal van; 1 vagy 2 diaval az oldal annyi csempet mutat, amennyi van. Nulla dia: nincs oldal (a hely rejtett).
 */
export const OLDAL_MERET = 3

export function ablakok<T>(
  elemek: readonly T[],
  meret: number = OLDAL_MERET,
): T[][] {
  const n = elemek.length
  if (n === 0) return []
  if (n <= meret) return [[...elemek]]
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: meret }, (_, j) => elemek[(i + j) % n]),
  )
}

/** A csempe fajtaja a dia cimkejebol (`eyebrow`): a szerkeszto a cimkeben mondja meg, mi az (Elolény, Termek, ReefClub, YouTube). Ismeretlen cimke semleges. */
export type CsempeFajta =
  "eloleny" | "termek" | "reefclub" | "youtube" | "egyeb"

const kisbetu = (s: string) =>
  s.toLocaleLowerCase("hu").normalize("NFD").replace(/[̀-ͯ]/g, "")

export function csempeFajta(
  dia: Pick<HeroDia, "eyebrow" | "cta_href">,
): CsempeFajta {
  const cimke = kisbetu(dia.eyebrow)
  if (/youtube/.test(cimke) || /youtu\.?be/.test(dia.cta_href ?? ""))
    return "youtube"
  if (/reef\s*club/.test(cimke)) return "reefclub"
  if (/elo\s*lenyek|eloleny|elo\s*allat/.test(cimke)) return "eloleny"
  if (/termek/.test(cimke)) return "termek"
  return "egyeb"
}
