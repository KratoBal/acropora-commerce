/**
 * A MARKA KIEMELO SZINE A CSS-BEN (card 15b5ad54): CSAK `#rrggbb`, es csak ha a fehér szoveg legalabb 4,5:1 kontrasztot kap rajta. A MASODIK/HARMADIK ZAR: az OS mentesekor es a commerce-ben is ellenorzott, de a kirakat nem
 * bizik benne, mert ez az ertek stilus-attributumba megy (egy rossz alak CSS-injekcio lehetne), es egy gyenge szin olvashatatlan feliratot adna.
 */
export const MARKA_SZIN_MIN_KONTRASZT = 4.5

const csatorna = (c: number): number => {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
}

export const kontrasztFeherrel = (hex: string): number => {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return (
    1.05 /
    (0.2126 * csatorna(r) + 0.7152 * csatorna(g) + 0.0722 * csatorna(b) + 0.05)
  )
}

export function markaSzin(ertek: unknown): string | null {
  return typeof ertek === "string" &&
    /^#[0-9a-fA-F]{6}$/.test(ertek) &&
    kontrasztFeherrel(ertek) >= MARKA_SZIN_MIN_KONTRASZT
    ? ertek.toLowerCase()
    : null
}
