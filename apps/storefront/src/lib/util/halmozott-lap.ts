/**
 * A "TOVABBI TERMEKEK" HALMOZOTT LISTAJA (task commerce-kategoria-rendezes-lapozas; murena QA, acrobot 70115 dontese).
 *
 * A gomb felirata hozzafuzest iger, a `?page=N` link viszont a kovetkezo lapot MUTATJA, az elozot lecserelve (merve a teszt
 * kirakaton 2026-12-10: 19-36 / 126). A `?page=N` marad a JS nelkuli es a kereso utja; a gomb JS-sel a `?lapig=N` cimre visz,
 * ahol a szerver az 1..N. lapot EGY listaban rajzolja (ugyanaz a lekerdezes, `limit = N * lapmeret`), es a lap az elso uj
 * termekre ugrik. A lista ugyanazokbol a szerveroldali kartyakbol all, mint az elso lap.
 *
 * MIERT TELJES BETOLTES, ES NEM KLIENSOLDALI HOZZAFUZES: a kartyak szerveroldaliak (kosar gomb, keszlet, ar), es a lista
 * lekerdezese a szurokbol (marka, tartas, opcio, rendezes) a szerveren all ossze; egy kliensoldali masolat ezt megduplazna.
 *
 * A FELSO HATAR: egy halmozott lista legfeljebb `HALMOZOTT_MAX` lap (a lekerdezes merete korlatos marad); azon tul a gomb a sima
 * `?page=N` linket koveti.
 */
export const HALMOZOTT_MAX = 20

/** A `lapig` parameter erteke, ha ervenyes (2..HALMOZOTT_MAX egesz), kulonben `null`. */
export function halmozottLapszam(ertek: string | undefined): number | null {
  if (!ertek || !/^[0-9]{1,4}$/.test(ertek)) return null
  const n = Number(ertek)
  return n >= 2 && n <= HALMOZOTT_MAX ? n : null
}
