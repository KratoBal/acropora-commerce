import LocalizedClientLink from "@modules/common/components/localized-client-link"

export type CsomagSor = { qty: number; handle: string; title: string }

/**
 * A CSOMAG TARTALMA (K4, card b89be7de): a megtalált összetevők, darabszámmal és a termékoldalra mutató hivatkozással. Tiszta megjelenítő:
 * a lekérdezés a `index.tsx`-ben van, hogy ez adatbázis és hálózat nélkül mérhető legyen. Üres listára nem rajzol semmit (egy üres
 * doboz, ami késznek látszik, rosszabb a hiányzónál).
 */
export default function CsomagLista({
  sorok,
  cim,
}: {
  sorok: readonly CsomagSor[]
  cim: string
}) {
  if (sorok.length === 0) return null

  return (
    /* the product page's own width, colour and type (the frame above it): without them the box stood full bleed in the system font (test shop walk, 2026-12-24) */
    <section
      className="bg-tk-bg"
      aria-label={cim}
      data-testid="csomag-tartalom"
    >
      <div className="mx-auto w-full max-w-[1352px] px-4 pb-10 font-text text-body text-tk-ink lg:px-6">
        <h2 className="mb-4 text-h2 text-tk-ink">{cim}</h2>
        <ul className="flex flex-col gap-y-2 rounded-[var(--r-card)] bg-tk-surface p-4 shadow-[var(--sh-1)] lg:p-6">
          {sorok.map((sor) => (
            <li key={sor.handle} data-testid="csomag-osszetevo">
              <span className="tabular-nums">{sor.qty} ×</span>{" "}
              <LocalizedClientLink
                href={`/termek/${sor.handle}`}
                className="underline underline-offset-2 hover:no-underline"
              >
                {sor.title}
              </LocalizedClientLink>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
