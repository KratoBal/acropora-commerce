const vonal = (meret: number, d: string, vastag = 2) => (
  <svg
    width={meret}
    height={meret}
    viewBox={`0 0 ${meret} ${meret}`}
    fill="none"
    stroke="currentColor"
    strokeWidth={vastag}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
)

export const IkonX = () => vonal(20, "M4 4l12 12M16 4L4 16")
export const IkonKisX = () => vonal(10, "M1.5 1.5l7 7M8.5 1.5l-7 7", 1.8)
export const IkonNyil = () => vonal(16, "M6 3l5 5-5 5")
export const IkonKuldes = () => vonal(20, "M10 16V4M5 9l5-5 5 5")
export const IkonTelefon = () =>
  vonal(
    18,
    "M3 2.5h3l1.5 4L5.7 8a9 9 0 004.3 4.3l1.5-1.8 4 1.5v3c0 .6-.4 1-1 1C7.7 16 2 10.3 2 3.5c0-.6.4-1 1-1z",
    1.6,
  )
export const IkonLevel = () =>
  vonal(
    18,
    "M3.5 3.5h11a1.5 1.5 0 011.5 1.5v8a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 012 13V5a1.5 1.5 0 011.5-1.5zM2.5 5L9 10l6.5-5",
    1.6,
  )
export const IkonAllj = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="2" y="2" width="12" height="12" rx="2" fill="currentColor" />
  </svg>
)
