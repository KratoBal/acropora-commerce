/**
 * A MENNYISEG-LEPTETO (Picasso kosar.html `.qty`): 44 px magas, 1,5 px keret, ket 44 px-es gomb (− / +) es kozepen a szam (mono betu, 600). A kosar sora hasznalja az A v2-ben a mennyiseg-legordulo helyett. A gombok
 * `aria-label`-t kapnak (a felirat a jel, nem szoveg); a szam `output` (a felolvaso a valtozast felolvassa). Lepni nem tud maga: a hivo adja a kovetkezo / elozo erteket (a kosarban a termek sajat minimuma, lepeskozze es
 * rendelesi maximuma szerinti lista), ezert a "nincs tovabb" a hivo `novelheto` / `csokkenthet` jele. A TILTAS `aria-disabled`, NEM `disabled` (barracuda 73267): a `disabled` a fokuszalt gombrol leveszi a fokuszt, es a billentyuzetes vevo minden lepes utan a lap elejerol tabolna ujra; az `aria-disabled` gomb fokuszban marad, a kattintast a kezelo nyeli el.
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
    "h-full w-[var(--touch)] cursor-pointer bg-transparent text-[20px] leading-none text-tk-ink transition-colors duration-[var(--dur-fast)] hover:bg-[#eef2f6] active:bg-[#e1e8ee] aria-disabled:cursor-not-allowed aria-disabled:text-tk-muted aria-disabled:hover:bg-transparent aria-disabled:active:bg-transparent"
  return (
    <div
      className="inline-flex h-[var(--touch)] items-center rounded-[var(--r-btn)] border-[1.5px] border-[color:var(--field-border)] bg-white"
      data-testid={dataTestid}
    >
      <button
        type="button"
        aria-label={csokkentCimke}
        className={`${gomb} rounded-l-[calc(var(--r-btn)-2px)]`}
        onClick={() => !(tiltott || !csokkenthet) && onCsokkent()}
        aria-disabled={tiltott || !csokkenthet}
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
        onClick={() => !(tiltott || !novelheto) && onNovel()}
        aria-disabled={tiltott || !novelheto}
        data-testid={`${dataTestid}-novel`}
      >
        +
      </button>
    </div>
  )
}
