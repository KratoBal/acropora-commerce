/**
 * AMIT AZ ABLAK ES A LAP TOBBI RESZE KOZOSEN TUD (kartya 99a83bee): melyik termek lapja van nyitva, es nyitva van-e az ablak. Az ablak a kozos keretben all, a
 * termeklap alatta, ezert egyik sem adhat a masiknak propot. Kulso konyvtar nem kell hozza: a React `useSyncExternalStore`-ja olvassa.
 *
 * KI MIT IR: a termeklap a `nezettTermek`-et (nyitaskor a termeket, elhagyaskor `null`-t); az `ablakNyitva`-t a figura, a lablec „Kérdezd Sutyerákot” hivatkozasa, az
 * ablak X-e es a termekcsik, amikor elobb valtozatot kell valasztani.
 */
export type NezettTermek = { nev: string; handle: string }

export type Tar<T> = {
  most: () => T
  /** A szerveren es az elso kirajzolasnal: a kezdoertek, hogy a hidratalas egyezzen. */
  kezdo: () => T
  legyen: (ertek: T) => void
  figyel: (hivando: () => void) => () => void
}

export function tar<T>(kezdo: T): Tar<T> {
  let ertek = kezdo
  const figyelok = new Set<() => void>()
  return {
    most: () => ertek,
    kezdo: () => kezdo,
    legyen: (uj) => {
      if (Object.is(uj, ertek)) return
      ertek = uj
      figyelok.forEach((hivando) => hivando())
    },
    figyel: (hivando) => {
      figyelok.add(hivando)
      return () => void figyelok.delete(hivando)
    },
  }
}

export const nezettTermek = tar<NezettTermek | null>(null)
export const ablakNyitva = tar(false)

/**
 * A TERMEKCSIK HELYE AZ ABLAKBAN: az ablak ezt az ures elemet rajzolja a jelzes ala (`ref={termekcsikHelye.legyen}`, tehat csak nyitva van), a termeklap pedig ide rajzolja be a
 * csikot (`createPortal`). A csik igy a termeklap resze marad, tehat ugyanazt a kivalasztott valtozatot es darabszamot latja, mint a lap Kosarba gombja.
 */
export const termekcsikHelye = tar<HTMLElement | null>(null)
