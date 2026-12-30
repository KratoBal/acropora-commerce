"use client"

import { useEffect, useRef, useState } from "react"

import { kepAttributumok } from "@lib/util/optimalizalt-kep"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import TeljesBetoltesLink from "@modules/common/components/teljes-betoltes-link"
import PlaceholderImage from "@modules/common/icons/placeholder-image"
import { KARTYA } from "@modules/common/megjelenes"

import type { Csempe } from "./kategoria-csempek.data"

/**
 * A CSEMPE KEPENEK MEGJELENITETT SZELESSEGE (T11): telefonon ket oszlop (`px-4`, `gap-x-3`), 1024 px-tol negy (`small:px-16`, `lg:gap-x-6`), a 1440 px-es
 * kereten belul; a kartya `p-3` belso margoja levonva. A kategorialap keskenyebb racsaban ez felfele kerekit, ami csak egy lepcsovel nagyobb valtozat.
 */
export const CSEMPE_KEP_SIZES =
  "(min-width: 1440px) 290px, (min-width: 1024px) calc((100vw - 200px) / 4), calc(50vw - 40px)"

/** A ralepes-szandek: ennyi ideig kell az egernek a csempen allnia, hogy a lista kinyiljon (gorgetes kozben ne nyiljon veletlenul). */
export const RALEPES_KESLELTETES_MS = 150

/** A lista csak egeres, asztali nezeten nyilik (telefonon, tableten a csempe sima link, az alkategoriak a cel-oldalon vannak). */
const EGERES_ASZTALI = "(hover: hover) and (min-width: 1024px)"
const egeresAsztali = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(EGERES_ASZTALI).matches

/**
 * A FO- ES KOZTES KATEGORIA CSEMPE-RACSA (Balazs UNAS-mintaja, acrobot 72432). A szerkezet a mintaje, a megjelenes a sajat tokenjeink: fehér kartya, nagy kep (4:3, a termekfoto egeszben),
 * a kategoria neve h3 szerepben, 4 oszlop asztalon, 2 telefonon, sok levego; ralepesre a csempe 4 px-t emelkedik (arnyekkal, a kep nem nagyul). A kep nelkuli csempe nem rajzol kepet (nincs
 * generalt kep), a nev es a link marad.
 *
 * AZ ALKATEGORIA-LISTA (asztalon, egerrel): a csempe ALA nyilik, sajat tomor hatterrel, keretrel es arnyekkal, a szomszed csempek FOLE (nem tolja a rácsot). Kb 150 ms ralepes-szandek utan nyilik
 * (gorgetes kozben nem), a billentyuzet-fokuszra is nyilik, Escape zarja (az egeregyel mozdulatlanul is: WCAG 1.4.13), az egeret elvive vagy a fokuszt elvive csukodik. Telefonon nincs lista.
 */
function CsempeElem({ csempe }: { csempe: Csempe }) {
  const [nyitva, setNyitva] = useState(false)
  const idozito = useRef<ReturnType<typeof setTimeout> | null>(null)
  const gyoker = useRef<HTMLLIElement>(null)
  const torol = () => {
    if (idozito.current) clearTimeout(idozito.current)
    idozito.current = null
  }
  useEffect(() => torol, [])
  // Escape a LISTA NYITVA ALLAPOTABAN az egész dokumentumon zar: az egeret mozdulatlanul tartva a fokusz nem a csempen van (WCAG 1.4.13)
  useEffect(() => {
    if (!nyitva) return
    const billentyu = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        torol()
        setNyitva(false)
      }
    }
    document.addEventListener("keydown", billentyu)
    return () => document.removeEventListener("keydown", billentyu)
  }, [nyitva])
  const vanLista = csempe.alkategoriak.length > 0
  const Link = csempe.teljesBetoltes ? TeljesBetoltesLink : LocalizedClientLink

  return (
    <li
      ref={gyoker}
      className="relative"
      data-testid="kategoria-csempe"
      onMouseEnter={() => {
        if (!vanLista || !egeresAsztali()) return
        torol()
        idozito.current = setTimeout(
          () => setNyitva(true),
          RALEPES_KESLELTETES_MS,
        )
      }}
      onMouseLeave={() => {
        torol()
        setNyitva(false)
      }}
      onFocus={(e) => {
        // csak a billentyuzet-fokusz nyit (az egeres kattintas navigal)
        if (vanLista && egeresAsztali() && e.target.matches(":focus-visible"))
          setNyitva(true)
      }}
      onBlur={(e) => {
        if (!gyoker.current?.contains(e.relatedTarget as Node | null))
          setNyitva(false)
      }}
    >
      <Link
        href={csempe.href}
        className={`${KARTYA} flex h-full flex-col p-3 text-tk-ink transition-[box-shadow,transform] duration-[var(--dur-base)] ease-[var(--ease-out)] hover:-translate-y-1 hover:shadow-[var(--sh-hover)] focus-visible:outline-offset-[-3px]`}
      >
        <span className="relative block aspect-[4/3] w-full overflow-hidden rounded-[var(--r-btn)] bg-tk-bg">
          {csempe.kep ? (
            // eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>) when the address is the shop's own /static/ image, so the image is optimised
            <img
              {...kepAttributumok({
                src: csempe.kep,
                alt: "",
                width: 640,
                height: 480,
                sizes: CSEMPE_KEP_SIZES,
              })}
              alt=""
              className="h-full w-full bg-white object-contain"
              data-testid="kategoria-csempe-kep"
            />
          ) : (
            // kep nelkul a szurke mezo kozepen a kep-ikon (Picasso 73748): szandekos hianynak latszik, ugyanaz a nyelv, mint a kosar kep nelkuli termekenel
            <span
              aria-hidden="true"
              className="absolute inset-0 flex items-center justify-center text-tk-muted"
              data-testid="kategoria-csempe-nincs-kep"
            >
              <PlaceholderImage size={32} />
            </span>
          )}
        </span>
        <span className="mt-3 block text-center font-text text-h3">
          {csempe.nev}
        </span>
      </Link>
      {vanLista ? (
        <ul
          hidden={!nyitva}
          className="absolute inset-x-0 top-full z-30 mt-1 rounded-[var(--r-card)] border border-tk-line bg-tk-surface p-2 shadow-[var(--sh-hover)] max-lg:hidden"
          data-testid="kategoria-csempe-alkategoriak"
        >
          {csempe.alkategoriak.map((alkategoria) => (
            <li key={alkategoria.id}>
              <LocalizedClientLink
                href={alkategoria.href}
                className="flex min-h-[var(--touch)] items-center rounded-[var(--r-btn)] px-2 font-text text-body text-tk-ink hover:bg-tk-bg focus-visible:outline-offset-[-3px]"
              >
                {alkategoria.nev}
              </LocalizedClientLink>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export default function KategoriaCsempek({
  csempek,
  cim,
  sorban = false,
}: {
  csempek: Csempe[]
  /** A racs felolvasott neve (a szerver-oldal forditja: a kliens-komponens nem kaphat fuggvenyt). */
  cim: string
  /** On a phone the tiles stand in ONE horizontally scrollable row, so the products of the page do not start below a wall of tiles (category page); default false: the grid. */
  sorban?: boolean
}) {
  if (csempek.length === 0) return null
  return (
    <ul
      className={`grid grid-cols-2 gap-x-3 gap-y-5 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-8${sorban ? " max-xsmall:flex max-xsmall:overflow-x-auto max-xsmall:pb-2 max-xsmall:[&>li]:w-[140px] max-xsmall:[&>li]:shrink-0" : ""}`}
      aria-label={cim}
      data-testid="kategoria-csempek"
    >
      {csempek.map((csempe) => (
        <CsempeElem key={csempe.id} csempe={csempe} />
      ))}
    </ul>
  )
}
