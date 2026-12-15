"use client"

import type { ValasztoSor } from "./sorok"

/**
 * A SZALLITASI MOD VALASZTOJA A KOSAR OSSZEGZESEBEN (A v2, Picasso kosar.html `fieldset.ship`): egy rádiocsoport, soronkent a mod neve, alatta egy kis alsor, jobbra "Ingyenes" vagy egy fix ar. CSAK ELOVALASZTAS (acrobot 73256): a
 * valasztast a hivo megjegyzi, a kosar semmit nem allit be a boltban; a penztar szallitasi lepese az elovalasztott modot hozza elore. A radio natív `input`: billentyuzettel (nyilak) es felolvasoval mukodik.
 */
export default function SzallitasValaszto({
  sorok,
  kivalasztott,
  onValaszt,
  cimke,
}: {
  sorok: readonly ValasztoSor[]
  kivalasztott: string | null
  onValaszt: (azonosito: string) => void
  /** a csoport neve a felolvasonak */
  cimke: string
}) {
  if (sorok.length === 0) return null
  return (
    <fieldset className="flex flex-col gap-2" data-testid="szallitas-valaszto">
      <legend className="sr-only">{cimke}</legend>
      {sorok.map((sor) => {
        const be = kivalasztott === sor.azonosito
        return (
          <label
            key={sor.azonosito}
            className={`flex min-h-[var(--touch)] cursor-pointer items-start gap-3 rounded-[var(--r-btn)] border-[1.5px] px-3 py-2.5 transition-colors duration-[var(--dur-fast)] ${be ? "border-tk-ink bg-white" : "border-[color:var(--field-border)] bg-white hover:border-[color:var(--field-border-hover)]"}`}
            data-testid="szallitas-valaszto-sor"
          >
            <input
              type="radio"
              name="kosar-szallitas"
              value={sor.azonosito}
              checked={be}
              onChange={() => onValaszt(sor.azonosito)}
              className="mt-1 h-4 w-4 shrink-0 accent-[color:var(--ink)]"
              data-testid="szallitas-valaszto-radio"
            />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold text-tk-ink">{sor.nev}</span>
              <span
                className="text-small text-tk-muted"
                data-testid="szallitas-valaszto-alsor"
              >
                {sor.alsor}
              </span>
            </span>
            {sor.jobb ? (
              <span
                className={`shrink-0 font-num font-semibold ${sor.jobb.tipus === "ingyenes" ? "text-tk-ok" : "text-tk-ink"}`}
                data-testid="szallitas-valaszto-jobb"
              >
                {sor.jobb.szoveg}
              </span>
            ) : null}
          </label>
        )
      })}
    </fieldset>
  )
}
