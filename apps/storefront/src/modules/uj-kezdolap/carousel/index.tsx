"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import { kepAttributumok } from "@lib/util/optimalizalt-kep"
import DiaLink from "@modules/common/components/dia-link"
import type { HeroDia } from "@modules/kezdolap/tartalom"

import { ablakok, csempeFajta, type CsempeFajta } from "./ablakok"

/** Az automata valtas ideje: 7 masodperc (Luca/Balazs, A v2). */
export const VALTAS_MS = 7000

export type CarouselDia = Pick<
  HeroDia,
  | "eyebrow"
  | "title"
  | "caption"
  | "caption2"
  | "cta_href"
  | "image_url"
  | "image_alt"
>

const CIMKE_SZIN: Record<CsempeFajta, string> = {
  // a #1f8a4c a feher 13 px felirattal 4,38:1 (AA 4,5 alatt); a kartyak jelolojenek --ok szine (#157a43) 5,39:1 (Picasso 73225)
  eloleny: "bg-tk-ok",
  termek: "bg-a2-ocean",
  reefclub: "bg-[#0f7c8a]",
  youtube: "bg-[#c4301f]",
  egyeb: "bg-a2-navy",
}

/**
 * A CSEMPEK KEPENEK MEGJELENITETT SZELESSEGE (T11): telefonon a nagy csempe a teljes sor (`px-4`), a ket kicsi fel-fel; 1024 px-tol a carousel a 240 px-es
 * kategoria-oszlop mellett all (`small:px-16`, `gap-4`), ket harmad a nagy, egy harmad a kicsik, a 1440 px-es kereten belul.
 */
export const NAGY_KEP_SIZES =
  "(min-width: 1440px) 700px, (min-width: 1024px) calc((100vw - 400px) * 2 / 3), calc(100vw - 32px)"
export const KIS_KEP_SIZES =
  "(min-width: 1440px) 350px, (min-width: 1024px) calc((100vw - 400px) / 3), calc(50vw - 22px)"

function Csempe({
  dia,
  nagy,
  elso,
}: {
  dia: CarouselDia
  nagy: boolean
  /** az elso oldal nagy kepe: a kezdolap LCP-kepe (T12), `fetchpriority="high"` */
  elso: boolean
}) {
  const fajta = csempeFajta(dia)
  /* a SMALL tile on a phone: the picture on top, the text in its own strip under it, so the name is not written over the words printed on the pictured box. Without a picture there is no strip: the
     text stays at the bottom, clear of the badge */
  const sav = (osztaly: string) => (nagy || !dia.image_url ? "" : ` ${osztaly}`)
  const belso = (
    <>
      {dia.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- the attributes come from getImageProps (Next's documented route to a plain <img>) when the address is the shop's own /static/ image, so the image is optimised
        <img
          {...kepAttributumok({
            src: dia.image_url,
            alt: dia.image_alt,
            width: nagy ? 1400 : 700,
            height: nagy ? 1000 : 500,
            sizes: nagy ? NAGY_KEP_SIZES : KIS_KEP_SIZES,
            elso,
          })}
          alt={dia.image_alt}
          draggable={false}
          className={`absolute inset-0 h-full w-full object-cover object-center${sav("max-xsmall:static max-xsmall:h-[130px] max-xsmall:shrink-0")}`}
        />
      ) : null}
      <span
        className={`absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/70 to-transparent${sav("max-xsmall:hidden")}`}
      />
      {dia.eyebrow ? (
        <span
          className={`absolute left-3 top-3 rounded-[3px] px-2 py-0.5 font-text text-label text-white ${CIMKE_SZIN[fajta]}`}
          data-testid="uj-carousel-cimke"
        >
          {dia.eyebrow}
        </span>
      ) : null}
      {fajta === "youtube" ? (
        <span
          aria-hidden="true"
          className={`absolute left-1/2 top-1/2 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#c4301f] text-white${sav("max-xsmall:top-[65px]")}`}
        >
          <svg width="22" height="22" viewBox="0 0 20 20" fill="currentColor">
            <path d="M6 4l10 6-10 6z" />
          </svg>
        </span>
      ) : null}
      <span
        className={`absolute inset-x-0 bottom-0 p-4 text-white${sav("max-xsmall:static max-xsmall:p-3")}`}
        data-testid="uj-carousel-szoveg"
      >
        <span
          /* a small tile on a phone is 150 px high: at most three title lines, and no description under it (the product tile keeps its price), or the title climbs over the badge */
          className={`block font-semibold leading-tight ${nagy ? "text-[28px]" : "text-[17px] max-xsmall:line-clamp-3"}`}
        >
          {dia.title}
        </span>
        {dia.caption ? (
          <span
            className={`mt-1 block text-[13px] text-white/85 ${nagy ? "" : fajta === "termek" ? "max-xsmall:line-clamp-1" : "max-xsmall:hidden"}`}
          >
            {dia.caption}
          </span>
        ) : null}
      </span>
      {fajta === "youtube" && dia.caption2 ? (
        <span
          className={`absolute bottom-3 right-3 rounded-[3px] bg-black/75 px-1.5 py-0.5 text-[12px] font-semibold text-white${sav("max-xsmall:bottom-auto max-xsmall:top-[98px]")}`}
        >
          {dia.caption2}
        </span>
      ) : null}
    </>
  )
  const osztaly = `relative block h-full overflow-hidden rounded-[4px] bg-a2-navy ${
    nagy
      ? "min-h-[260px] small:row-span-2 small:min-h-[420px]"
      : /* ONE height on a phone whatever the text (picture 130 px + three title lines and the price), or the page below jumps at every turn of the carousel */
        "min-h-[150px] max-xsmall:flex max-xsmall:min-h-[246px] max-xsmall:flex-col"
  }`
  return dia.cta_href ? (
    <DiaLink
      href={dia.cta_href}
      className={osztaly}
      data-testid="uj-carousel-csempe"
    >
      {belso}
    </DiaLink>
  ) : (
    <div className={osztaly} data-testid="uj-carousel-csempe">
      {belso}
    </div>
  )
}

/**
 * AZ A V2 NYITOOLDAL FELSO CAROUSELJE (card e9517f61): a meglevo hero-diak (OS-szerkeszto) HAROMESEVEL, egy nagy es ket kicsi csempe EGYUTT valt, 7 masodpercenkent. Egerre es fokuszra megall (az
 * elhagyaskor folytatodik), csokkentett mozgasnal nincs automata valtas; a lapozo pottyok es a nyilak mindig mukodnek. Nincs dia (ures rekord): a hely rejtett, MINTA-adat soha nem rajzolodik.
 * A csempe fajtajat a dia cimkeje (`eyebrow`) mondja (Eloleny, Termek, ReefClub, YouTube), a kep, a cim, a felirat es a hivatkozas a dia sajat mezoi.
 */
export default function Carousel({ diak }: { diak: readonly CarouselDia[] }) {
  const t = useTranslate()
  const oldalak = useMemo(() => ablakok(diak), [diak])
  const darab = oldalak.length
  const [allas, setAllas] = useState(0)
  const [rajta, setRajta] = useState(false)
  const [szunet, setSzunet] = useState(false)
  const [csokkentett, setCsokkentett] = useState(false)

  const lep = useCallback(
    (merre: number) =>
      setAllas((mostani) => (mostani + merre + darab) % Math.max(darab, 1)),
    [darab],
  )

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) {
      setCsokkentett(true)
      return
    }
    const kerdes = window.matchMedia("(prefers-reduced-motion: reduce)")
    setCsokkentett(kerdes.matches)
    const valtozas = (e: MediaQueryListEvent) => setCsokkentett(e.matches)
    kerdes.addEventListener("change", valtozas)
    return () => kerdes.removeEventListener("change", valtozas)
  }, [])

  // minden lepes (automata vagy kezi) ujrainditja az idozitot: egy kezi lapozas utan nem kovetkezik azonnal egy automata
  useEffect(() => {
    if (darab < 2 || rajta || szunet || csokkentett) return
    const idozito = window.setInterval(() => {
      if (!document.hidden) lep(1)
    }, VALTAS_MS)
    return () => window.clearInterval(idozito)
  }, [allas, darab, rajta, szunet, csokkentett, lep])

  if (darab === 0) return null
  const oldal = oldalak[Math.min(allas, darab - 1)]

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("ujKezdolap.carouselLabel")}
      className="flex h-full flex-col"
      data-testid="uj-carousel"
      data-automata={
        darab < 2 || rajta || szunet || csokkentett ? "all" : "lep"
      }
      onMouseEnter={() => setRajta(true)}
      onMouseLeave={() => setRajta(false)}
      onFocus={() => setRajta(true)}
      onBlur={() => setRajta(false)}
    >
      <div
        className="grid flex-1 grid-cols-2 gap-3 small:grid-cols-[2fr_1fr] small:grid-rows-2"
        aria-live="off"
      >
        {oldal.map((dia, i) => (
          <div
            key={`${allas}-${i}`}
            className={
              i === 0
                ? "col-span-2 h-full small:col-span-1 small:row-span-2"
                : "h-full"
            }
          >
            <Csempe dia={dia} nagy={i === 0} elso={allas === 0 && i === 0} />
          </div>
        ))}
      </div>
      {darab > 1 ? (
        // the floating assistant steps aside rather than cover one of these (`modules/sutyerak/also-hely`)
        <div
          className="mt-3 flex flex-wrap items-center justify-center gap-0.5 xsmall:gap-2"
          data-sarok-szabad
        >
          <button
            type="button"
            onClick={() => lep(-1)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-a2-line bg-white text-a2-ink"
            aria-label={t("ujKezdolap.carouselPrev")}
          >
            ‹
          </button>
          {oldalak.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setAllas(i)}
              aria-label={t("ujKezdolap.carouselGo", { n: String(i + 1) })}
              aria-current={i === allas ? "true" : undefined}
              className="relative mx-1 flex h-11 w-7 items-center justify-center before:absolute before:left-1/2 before:top-0 before:h-11 before:w-11 before:-translate-x-1/2 before:content-['']"
            >
              <span
                className={`block h-1.5 w-7 rounded-full ${i === allas ? "bg-a2-orange" : "bg-[#c9d3db]"}`}
              />
            </button>
          ))}
          {/* LATHATO SZUNET / LEJATSZAS (Picasso Mozgas, 14. sor): a carousel megall egerre, fokuszra ES erre a gombra is; csokkentett mozgasnal nincs automata lepes, tehat a gomb sem kell */}
          {csokkentett ? null : (
            <button
              type="button"
              onClick={() => setSzunet((s) => !s)}
              aria-pressed={szunet}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-a2-line bg-white text-small text-a2-ink xsmall:w-auto xsmall:px-3"
              data-testid="uj-carousel-szunet"
            >
              {/* on a phone the pager row has no room for the word: an icon, and the word stays the button's name */}
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 14 14"
                fill="currentColor"
                className="xsmall:hidden"
              >
                <path
                  d={
                    szunet
                      ? "M3 1l10 6-10 6z"
                      : "M2 1h3.5v12H2zM8.5 1H12v12H8.5z"
                  }
                />
              </svg>
              <span className="max-xsmall:sr-only">
                {szunet
                  ? t("ujKezdolap.carouselPlay")
                  : t("ujKezdolap.carouselPause")}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => lep(1)}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-a2-line bg-white text-a2-ink"
            aria-label={t("ujKezdolap.carouselNext")}
          >
            ›
          </button>
        </div>
      ) : null}
    </section>
  )
}
