"use client"

import { useEffect, useRef } from "react"

import { LINK } from "@modules/common/megjelenes"

/**
 * A KIVALASZTOTT ATVETELI PONT KARTYAJA AZ A v2-BEN (Picasso 73083, 73111; barracuda 73110): 2 px tinta keret, "Kiválasztva" tabletta a pont tipusaval egy sorban ("Kiválasztva · Csomagautomata"), alatta a nev (15/600), a cim,
 * a reszletek, es a "Másik pont" a kozos link. A Foxpost- es a GLS-valaszto is ezt rajzolja (a regi, nagybetus sargarez "KIVALASZTOTT PONT" kartya helyett), kapcsolo mogott.
 *
 * FOKUSZ: ha a vevo MOST valasztott (`fokuszra`), a kartya fokuszt kap (`tabIndex=-1`), mert a lista vagy a kereso eltunik, es a felolvaso kulonben a semmiben marad. Oldalbetoltesnel (mar kivalasztott pont) nem
 * lop fokuszt.
 */
export default function KivalasztottPontKartya({
  kivalasztvaFelirat,
  tipus,
  tipusKep,
  nev,
  cim,
  reszletek,
  masikFelirat,
  onMasik,
  fokuszra = false,
  testId,
  masikTestId,
}: {
  kivalasztvaFelirat: string
  tipus?: string | null
  /** A tipus kis jelzese a tabletta mellett (a Foxpost ikonja, a GLS logoja), dekorativ. */
  tipusKep?: React.ReactNode
  nev?: string
  cim?: string | null
  reszletek?: string | null
  masikFelirat: string
  onMasik: () => void
  fokuszra?: boolean
  testId: string
  masikTestId: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (fokuszra) ref.current?.focus()
  }, [fokuszra])
  return (
    <div
      ref={ref}
      tabIndex={-1}
      // a fokuszalt kartya egyben bemondja, mi kapott fokuszt (barracuda 73156)
      role="group"
      aria-label={nev ? `${kivalasztvaFelirat}: ${nev}` : kivalasztvaFelirat}
      className="flex flex-col gap-1 rounded-[var(--r-btn)] border-2 border-tk-ink bg-tk-surface px-4 py-3 outline-none focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:[outline-color:var(--focus)]"
      data-testid={testId}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="inline-block rounded-[var(--r-pill)] bg-tk-ink px-2.5 py-0.5 font-text text-label text-white"
          data-testid="pont-kivalasztva-cimke"
        >
          {tipus ? `${kivalasztvaFelirat} · ${tipus}` : kivalasztvaFelirat}
        </span>
        {tipusKep}
      </div>
      <p className="min-w-0 break-words font-text text-body font-semibold text-tk-ink">
        {nev}
      </p>
      {cim ? (
        <p className="min-w-0 break-words font-text text-body text-tk-muted">
          {cim}
        </p>
      ) : null}
      {reszletek ? (
        <p className="font-text text-small text-tk-muted">{reszletek}</p>
      ) : null}
      <button
        type="button"
        onClick={onMasik}
        className={`${LINK} mt-1 min-h-[var(--touch)] self-start`}
        data-testid={masikTestId}
      >
        {masikFelirat}
      </button>
    </div>
  )
}
