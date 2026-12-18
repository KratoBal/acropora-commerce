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
    <section
      className="content-container my-10 small:my-14"
      aria-label={cim}
      data-testid="csomag-tartalom"
    >
      <h2 className="mb-4 text-lg font-semibold">{cim}</h2>
      <ul className="flex flex-col gap-y-2 text-base-regular">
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
    </section>
  )
}
