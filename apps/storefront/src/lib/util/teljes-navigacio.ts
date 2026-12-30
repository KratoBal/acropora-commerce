/**
 * TELJES NAVIGACIO, NEM A NEXT ROUTERE (task commerce-kategoria-rendezes-lapozas): a lista-lapok parameteres cimet a
 * `next.config` `beforeFiles` atirasa egy masik utvonal-fara viszi (`belso-utvonalak.js`), es a kliensoldali navigacio ezt nem
 * tolti be (merve a teszt kirakaton 2026-12-10). Kulon modul, hogy a teszt ki tudja cserelni: a jsdom `location`-je nem irhato.
 */
export function teljesNavigacio(cim: string): void {
  window.location.assign(cim)
}

/** A mostani lap uj dokumentumban (ugyanazert kulon modul). */
export function ujratolt(): void {
  window.location.reload()
}
