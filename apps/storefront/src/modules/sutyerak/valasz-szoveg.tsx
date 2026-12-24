import { Fragment } from "react"

/**
 * THE ANSWER'S TEXT: plain text with line breaks and `**bold**` parts (the contract). Every part is a React text node, so
 * whatever arrives is shown as text, never read as HTML.
 */
export function ValaszSzoveg({ szoveg }: { szoveg: string }) {
  return (
    <>
      {szoveg
        .split(/\n{2,}/)
        .filter((bekezdes) => bekezdes.trim())
        .map((bekezdes, b) => (
          <p key={b}>
            {bekezdes.split("\n").map((sor, s) => (
              <Fragment key={s}>
                {s > 0 ? <br /> : null}
                {sor
                  .split(/\*\*(.+?)\*\*/g)
                  .map((resz, i) =>
                    i % 2 ? (
                      <b key={i}>{resz}</b>
                    ) : (
                      <Fragment key={i}>{resz}</Fragment>
                    ),
                  )}
              </Fragment>
            ))}
          </p>
        ))}
    </>
  )
}
