"use client"

import { useEffect, useRef, useState } from "react"

/**
 * A CIKK NYITOKEPE (A v2, Picasso 73346): fekvo kep 16:9 vagassal, object-cover, 10 px sarok; a tarolt kepek NEM mind fekvok (a teszt boltban 0,75 es 1,78 kozott szoronak). A vagas nem vagjon le fejet / allatot:
 *  - fekvo (arany >= 1,45): 16:9, object-cover, kozepre;
 *  - kozel negyzetes (1,0-1,45): 4:3, object-cover (a vagas kicsi);
 *  - ALLO (< 1): NEM vagjuk: a teljes kep, a magassaga korlatozva (560 px), kozepre igazitva, a sav a lap foldje.
 * A kep merete a betolteskor derul ki (a tarolt adat nem hordozza): a kiszolgalt allapot a 16:9, es csak az allo / negyzetes kep vált. A `kep` a getImageProps attributumai (a kiszolgalo oldal adja, optimalizalt cimekkel).
 */
export default function Boritokep({
  kep,
}: {
  kep: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }
}) {
  const ref = useRef<HTMLImageElement>(null)
  const [forma, setForma] = useState<"fekvo" | "negyzetes" | "allo">("fekvo")
  useEffect(() => {
    const e = ref.current
    if (!e) return
    const meres = () => {
      if (!e.naturalWidth || !e.naturalHeight) return
      const arany = e.naturalWidth / e.naturalHeight
      setForma(arany >= 1.45 ? "fekvo" : arany >= 1 ? "negyzetes" : "allo")
    }
    if (e.complete) meres()
    e.addEventListener("load", meres)
    return () => e.removeEventListener("load", meres)
  }, [])
  const osztaly =
    forma === "allo"
      ? "mx-auto h-auto max-h-[min(60vh,560px)] w-auto max-w-full rounded-[var(--r-card)] object-contain"
      : `w-full rounded-[var(--r-card)] object-cover object-center ${forma === "fekvo" ? "aspect-video" : "aspect-[4/3]"}`
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>), so the image is optimised
    <img
      ref={ref}
      {...kep}
      alt={kep.alt ?? ""}
      className={osztaly}
      data-forma={forma}
      data-testid="tartalom-boritokep"
    />
  )
}
