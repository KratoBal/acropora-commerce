"use client"

import { getImageProps } from "next/image"
import { preload } from "react-dom"
import { useState, type ReactNode } from "react"

import { KEP_ARANY_OSZTALY, TovabbiKepek } from "./kep-meret"
import { KepSarok, useKepArany } from "./kep-sarok"

type Kep = { id?: string | null; url?: string | null }

/**
 * A MUSZAKI LAPOK KEP-BLOKKJA: NAGY KEP PLUSZ A SOR, KATTINTHATOAN.
 *
 * === MIERT KULON KOMPONENS, ES NEM A GALERIA ===
 *
 * A ket kep-ut MAS megjelenitovel dolgozik: a galeria `next/image`-dzsel, ez
 * sima `<img>`-gel. Az EGYESITESUK azt jelentene, hogy az egyik oldal
 * kep-kezelese megvaltozik (optimalizalas, meretezes) -- es azt egy
 * kattinthatosagot javito kor nem dontheti el.
 *
 * Ezert nem egyesitunk: mind a ket ut MEGTARTJA a sajat megjelenitojet, es
 * csak az ALLAPOT-kezeles kozos alakja ismetlodik. A sor maga (`TovabbiKepek`)
 * tenylegesen kozos.
 *
 * === MIERT KLIENS KOMPONENS ===
 *
 * A valasztas allapot, es a nagy kep meg a sor ugyanazt olvassa. A `Foto`
 * szerver komponens, tehat nem tud kezelot atadni a sornak -- pontosan ezert
 * allt a sor HOLTAN a muszaki lapokon is.
 *
 * Balazs szava (2026-09-09 16:37, Commerce frontend szal): "A kis kepek ott
 * vannak a nagy kep alatt a termekeknel de nem kattinthato. Jo lenne ha
 * kattintassa kicserelne a nagykepet."
 */
export const KepBlokk = ({
  kepek,
  alt,
  altok,
  jelolo = "vaz-foto",
  jelveny,
}: {
  kepek: Kep[]
  alt: string
  /** a kepek sajat alt-ja URL szerint (`kepAltok`, SEO P0 PR 9) */
  altok?: Record<string, string>
  jelolo?: string
  /** the unique piece's badge; it stands in the picture's own corner (`KepSarok`) */
  jelveny?: ReactNode
}) => {
  const [kivalasztott, setKivalasztott] = useState(0)

  const ervenyes = kepek.filter((k) => k.url)
  const nagy = ervenyes[kivalasztott] ?? ervenyes[0]
  const { arany, olvas } = useKepArany(nagy?.url)
  if (!nagy) return null

  // a sajat alt nyer; nelkule a mai alak marad: a termek neve, sorszam nelkul
  const nagyAlt = (nagy.url && altok?.[nagy.url]) || alt

  /*
    A FO KEP A NEXT OPTIMALIZALOJAN AT (FE-3, a webshop sajat optimalizaloja,
    `sharp` a storefront kontenerben): `srcset`/`sizes`, szelesseg es
    magassag, es `fetchpriority="high"` eloltoltessel, mert ez a lap LCP-eleme.
    A `getImageProps` a sima `<img>`-et tartja meg: az osztalyok, a jelolo es a
    CSS-horgony (`termeklap-nagykep`) valtozatlanok. A 1600x1000 a 16:10-es
    asztali doboz aranya; a valodi dobozt a CSS-arany adja, igy nincs elugras.
  */
  const { props: nagyKep } = getImageProps({
    src: nagy.url ?? "",
    alt: nagyAlt,
    width: 1600,
    height: 1000,
    sizes: "(min-width: 1024px) 860px, 100vw",
    priority: kivalasztott === 0,
    // a `getImageProps` a `priority`-bol nem tesz `fetchpriority`-t (merve a
    // helyi epitesen, 15.5.24), ezert kulon all
    fetchPriority: kivalasztott === 0 ? "high" : undefined,
  })

  /*
    AZ ELOTOLTO LINK (commerce-audit-p1, T4). A `<Image priority>` a fejbe
    `<link rel="preload" as="image">`-et tesz; a `getImageProps` + sima `<img>`
    ezt NEM, csak a `fetchpriority`-t az elemen -- vagyis a bongeszo a kepet
    csak az elem elolvasasakor kezdte kerni, az elo allatos lap `<Image>`-enel
    kesobb. Merve: 4,2 s a nem elo allatos terméklap LCP-je, 3,2 s az elo
    allatosé. Ugyanazt a hivast tesszuk, amit a Next tesz (`srcSet`, `sizes`,
    `fetchPriority`), a kijelolt elso kepre.
  */
  if (kivalasztott === 0 && nagyKep.src) {
    preload(nagyKep.src, {
      as: "image",
      imageSrcSet: nagyKep.srcSet,
      imageSizes: nagyKep.sizes,
      fetchPriority: "high",
    })
  }

  return (
    <div className="flex flex-col gap-2" data-testid="vaz-foto-blokk">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>), so the image is optimised */}
        <img
          {...nagyKep}
          // a server-drawn picture may load before the page wakes up: the ref reads it then
          ref={olvas}
          onLoad={(e) => olvas(e.currentTarget)}
          alt={nagyAlt}
          className={`termeklap-nagykep w-full ${KEP_ARANY_OSZTALY}`}
          style={{ objectFit: "contain" }}
          data-testid={jelolo}
        />
        {jelveny && <KepSarok arany={arany}>{jelveny}</KepSarok>}
      </div>
      {/*
        EGYETLEN KEPNEL NINCS SOR -- ugyanaz az ok, mint a galerianal: egy
        egy-csempes sor nem kinal valasztast, csak megismetli a folotte allo
        kepet.
      */}
      <TovabbiKepek
        kepek={(ervenyes.length > 1 ? ervenyes : []) as never}
        kivalasztott={kivalasztott}
        onValaszt={setKivalasztott}
      />
    </div>
  )
}
