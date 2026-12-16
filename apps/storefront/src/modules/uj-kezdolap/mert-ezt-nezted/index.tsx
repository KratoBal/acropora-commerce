"use client"

import { useEffect, useState } from "react"

import {
  megnezettKiegeszitok,
  type MegnezettKartya,
} from "@lib/data/uj-kezdolap-megnezett"
import { useTranslate } from "@lib/i18n/use-translate"
import { utolsoMegnezett } from "@lib/util/megnezett"
import { kepAttributumok } from "@lib/util/optimalizalt-kep"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { KARTYA } from "@modules/common/megjelenes"

/**
 * A "MERT A ... TERMEKET NEZTED" SOR (A v2; acrobot 71375): a vevo UTOLSO megnezett termekenek gondozott kiegeszitoi. A megnezett termek a BONGESZOBOL jon (`localStorage`, a termeklap jegyzi);
 * ures elozmenynel, ismeretlen termeknel vagy kiegeszito nelkuli termeknel a sor NEM jelenik meg (a latogato nem lat ures cimet). A lekerdezes egy szerver-muvelet: csak a handle megy ki.
 */
/** How many cards the row shows (the same either way: the viewed product's companions, or the picked ones). */
export const KARTYA_DARAB = 6

/** `darab` of the list in a random order (Fisher-Yates over a copy). */
export function veletlenek<T>(lista: readonly T[], darab: number): T[] {
  const masolat = [...lista]
  for (let i = masolat.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[masolat[i], masolat[j]] = [masolat[j]!, masolat[i]!]
  }
  return masolat.slice(0, darab)
}

export default function MertEztNezted({
  countryCode,
  valogatas = [],
}: {
  countryCode: string
  /**
   * THE POOL OF THE "NEKED VALOGATTUK" ROW (Balázs 2026-12-13 19:00 UTC: "random kivalasztott termekek jelenjenek meg"): with no viewing history, or when the last viewed
   * product has no companions, the row shows SIX OF THESE at random (the browser picks them on arrival, so two visitors on the same cached page see different ones), under
   * its own title. An empty pool and no history: the row is absent.
   */
  valogatas?: MegnezettKartya[]
}) {
  const t = useTranslate()
  const [adat, setAdat] = useState<{
    cim: string
    termekek: MegnezettKartya[]
    valogatott?: boolean
  } | null>(null)

  useEffect(() => {
    let aktiv = true
    let tarolo: Storage | undefined
    try {
      tarolo = window.localStorage
    } catch {
      tarolo = undefined
    }
    const utolso = utolsoMegnezett(tarolo)
    const valogatott = () => {
      if (valogatas.length > 0)
        setAdat({
          cim: "",
          termekek: veletlenek(valogatas, KARTYA_DARAB),
          valogatott: true,
        })
    }
    if (!utolso) {
      valogatott()
      return
    }
    void megnezettKiegeszitok(utolso.handle, countryCode)
      .then((valasz) => {
        if (!aktiv) return
        if (valasz) setAdat({ ...valasz, cim: valasz.cim || utolso.title })
        else valogatott()
      })
      .catch(() => {
        if (aktiv) valogatott()
      })
    return () => {
      aktiv = false
    }
  }, [countryCode, valogatas])

  if (!adat) return null
  // a cim sablonja a nyelve (a nev a sorrendben mashol all); a nev kiemelve, ezert a jelolo mentén vagjuk ketto
  const cimReszek = t("ujKezdolap.viewedTitle", { name: "\u0001" }).split(
    "\u0001",
  )
  return (
    <section
      className="mx-auto w-full max-w-[1440px] px-4 py-6 small:px-16"
      data-testid="uj-mert-ezt-nezted"
    >
      <h2 className="font-text text-h2 text-tk-ink">
        {adat.valogatott ? (
          <>
            {t("ujKezdolap.pickedTitle")}
            <span className="ml-3 font-text text-small font-normal text-tk-muted">
              {t("ujKezdolap.pickedHint")}
            </span>
          </>
        ) : (
          <>
            {cimReszek[0]}
            <span className="text-a2-orange-dark">{adat.cim}</span>
            {cimReszek[1]}
            <span className="ml-3 font-text text-small font-normal text-tk-muted">
              {t("ujKezdolap.viewedHint")}
            </span>
          </>
        )}
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-3 small:grid-cols-6">
        {adat.termekek.map((termek) => (
          <li key={termek.id}>
            <LocalizedClientLink
              href={`/termek/${termek.handle}`}
              className={`${KARTYA} group block h-full p-3 text-tk-ink transition-[box-shadow,transform] duration-[var(--dur-base)] ease-[var(--ease-out)] hover:-translate-y-1 hover:shadow-[var(--sh-hover)] motion-reduce:hover:translate-y-0`}
            >
              {/* A KEP KERET NELKUL ALL, mint a kategoria-lista kartyajan (a2-kartya; Picasso 72199): a `Thumbnail` sajat arnyek-keretet es sarkot ad, a fehér kartyan belul keret a keretben lenne */}
              <div className="aspect-[4/3] w-full overflow-hidden bg-white">
                {termek.thumbnail ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>) when the address is the shop's own /static/ image, so the image is optimised
                  <img
                    {...kepAttributumok({
                      src: termek.thumbnail,
                      alt: termek.title,
                      width: 400,
                      height: 300,
                      // ket oszlop telefonon, hat 1024 px-tol, a kartya `p-3` margojaval (T11)
                      sizes:
                        "(min-width: 1440px) 200px, (min-width: 1024px) calc((100vw - 188px) / 6), calc(50vw - 40px)",
                    })}
                    alt={termek.title}
                    className={`h-full w-full transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.04] motion-reduce:group-hover:scale-100 ${termek.eloAllat ? "object-cover" : "object-contain"}`}
                    data-testid="uj-valogattuk-kep"
                  />
                ) : null}
              </div>
              <p className="mt-2 line-clamp-2 min-h-[calc(var(--lh-h3)*2em)] font-text text-h3">
                {termek.title}
              </p>
              {termek.ar ? (
                <p className="mt-1 font-num text-price-card">{termek.ar}</p>
              ) : null}
            </LocalizedClientLink>
          </li>
        ))}
      </ul>
    </section>
  )
}
