/**
 * A SZURO-SOROK JELOLONEGYZETE ES SORA (Picasso 72338/72343): a kategorialista szuroiban (marka, tartasi csoportok, alkategoriak) a sor egy LINK, a negyzet csak jelzi, hogy a szuro be van-e kapcsolva (`aria-current`
 * mondja a felolvasonak). AZ A v2 NEZETBEN: 24 px-es negyzet, 1,5 px `--field-border` keret (3:1, WCAG 1.4.11), bekapcsolva tinta kitoltes feher pipaval; a sor torzs szerepu es legalabb 44 px magas
 * (a celpont). A KAPCSOLO NELKUL a regi 15 px-es doboz es sor valtozatlan marad (a regi oldalak, a keresesi talalatok lapja).
 */
export function JeloloNegyzet({ be, a2 }: { be: boolean; a2: boolean }) {
  if (!a2) {
    return (
      <span
        className={
          "h-[15px] w-[15px] shrink-0 border " +
          (be ? "border-acr-navy bg-acr-navy" : "border-acr-slate bg-acr-mist")
        }
        aria-hidden="true"
      />
    )
  }
  return (
    <span
      className={
        "inline-grid h-6 w-6 shrink-0 place-items-center rounded-[6px] border-[1.5px] " +
        (be ? "border-tk-ink bg-tk-ink" : "border-tk-field bg-tk-surface")
      }
      aria-hidden="true"
      data-testid="szuro-jelolo"
    >
      {be ? (
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="#fff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 8.5l3.2 3.2L13 4.8" />
        </svg>
      ) : null}
    </span>
  )
}

/** A szuro-sor linkjenek osztalya: regi vagy A v2. */
export function szuroSorOsztaly(a2: boolean, be: boolean | null): string {
  if (a2)
    return (
      "flex min-h-[var(--touch)] items-center justify-between gap-2 font-text text-body hover:text-tk-ink " +
      (be === false ? "text-tk-muted" : "text-tk-ink")
    )
  return (
    "erintocel-sor flex items-center justify-between gap-2 text-[14px] leading-[22px] hover:text-acr-ink " +
    (be === true ? "text-acr-ink" : "text-acr-slate")
  )
}
