/**
 * A MENNYISEG-LEPTETO (Picasso kosar.html `.qty`): 44 px magas, 1,5 px keret, ket 44 px-es gomb (− / +) es kozepen a szam (mono betu, 600). A kosar sora hasznalja az A v2-ben a mennyiseg-legordulo helyett. A gombok
 * `aria-label`-t kapnak (a felirat a jel, nem szoveg); a szam `output` (a felolvaso a valtozast felolvassa). Lepni nem tud maga: a hivo adja a kovetkezo / elozo erteket (a kosarban a termek sajat minimuma, lepeskozze es
 * rendelesi maximuma szerinti lista), ezert a "nincs tovabb" a hivo `disabled`-je.
 */
export default function Lepteto({
  ertek,
  csokkenthet,
  novelheto,
  onCsokkent,
  onNovel,
  csokkentCimke,
  novelCimke,
  mertekCimke,
  tiltott = false,
  "data-testid": dataTestid = "lepteto",
}: {
  ertek: number
  csokkenthet: boolean
  novelheto: boolean
  onCsokkent: () => void
  onNovel: () => void
  csokkentCimke: string
  novelCimke: string
  /** a mennyiseg neve a felolvasonak ("Mennyiség") */
  mertekCimke: string
  /** pl. a sor frissul: egyik gomb sem nyomhato */
  tiltott?: boolean
  "data-testid"?: string
}) {
  const gomb =
    "h-full w-[var(--touch)] cursor-pointer bg-transparent text-[20px] leading-none text-tk-ink transition-colors duration-[var(--dur-fast)] hover:bg-[#eef2f6] active:bg-[#e1e8ee] disabled:cursor-not-allowed disabled:text-tk-muted disabled:hover:bg-transparent"
  return (
    <div
      className="inline-flex h-[var(--touch)] items-center rounded-[var(--r-btn)] border-[1.5px] border-tk-line bg-white"
      data-testid={dataTestid}
    >
      <button
        type="button"
        aria-label={csokkentCimke}
        className={`${gomb} rounded-l-[calc(var(--r-btn)-2px)]`}
        onClick={onCsokkent}
        disabled={tiltott || !csokkenthet}
        data-testid={`${dataTestid}-csokkent`}
      >
        −
      </button>
      <output
        aria-label={mertekCimke}
        className="min-w-[34px] text-center font-num font-semibold"
        data-testid={`${dataTestid}-ertek`}
      >
        {ertek}
      </output>
      <button
        type="button"
        aria-label={novelCimke}
        className={`${gomb} rounded-r-[calc(var(--r-btn)-2px)]`}
        onClick={onNovel}
        disabled={tiltott || !novelheto}
        data-testid={`${dataTestid}-novel`}
      >
        +
      </button>
    </div>
  )
}
