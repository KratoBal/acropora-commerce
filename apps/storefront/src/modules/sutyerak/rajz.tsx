/**
 * THE FIGURE, IN THE APPROVED LAYERS (Picasso, `jobb-sarok/`): square layers on top of each other. Only the resting pose is
 * mirrored (it looks into the page from the right corner); the others carry a tick or a question mark, which must not be mirrored.
 */
export type Poz = "pihen" | "valaszol" | "keres" | "elakadt"

const RETEGEK: Record<Poz, readonly string[]> = {
  pihen: ["pihen-para", "pihen-alap", "pihen-szem"],
  valaszol: ["valaszol-alap", "beszedbuborek"],
  keres: ["keres-alap", "nagyito-ollo"],
  elakadt: ["sutyerak-elakadt"],
}

export function Rajz({ poz }: { poz: Poz }) {
  return (
    <span
      className={poz === "pihen" ? "sk-rajz sk-tukor" : "sk-rajz"}
      data-poz={poz}
      aria-hidden="true"
    >
      {RETEGEK[poz].map((reteg) => (
        // fixed local files already cut to size; the image optimiser would only add requests
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={reteg}
          src={`/images/sutyerak/${reteg}.webp`}
          alt=""
          className={`sk-r-${reteg}`}
          draggable={false}
        />
      ))}
    </span>
  )
}
