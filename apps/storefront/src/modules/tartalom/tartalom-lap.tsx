import type { Metadata } from "next"
import { notFound } from "next/navigation"

import {
  tartalomHandleAlapjan,
  type TartalomFajta,
  type TartalomOldal,
} from "@lib/data/tartalom"
import { localeOf } from "@lib/i18n/locale"
import {
  indexelhetoRobots,
  lapCim,
  leirasSzovegbol,
  openGraph,
} from "@lib/seo/oldal-metaadat"
import { cikkLd, morzsaLd } from "@lib/seo/strukturalt-adat"
import { decodeHandleParam } from "@lib/util/decode-handle-param"
import { getBaseURL } from "@lib/util/env"
import {
  tudastarCikkCanonical,
  tartalmiOldalCanonical,
} from "@lib/util/lap-canonical"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { tartalomNyelvE } from "@lib/util/tartalom-torzs"
import JsonLd from "@modules/common/components/json-ld"

import { TartalomOldalSablon } from "./tartalom-oldal"

/**
 * A TARTALMI LAPOK KOZOS RESZE (d99794b8): a Tudastar cikke (`ARTICLE`, a handle az utvonalbol) es az allando oldalak (`PAGE`, a handle
 * rogzitett: `rolunk`, `cegtortenet`, `szolgaltatasok`). Ket kapu van, mindketto 404:
 *  - a nem magyar szegmens (`en-hu`): a tartalom csak magyarul letezik;
 *  - a rossz fajta: egy cikk handle-je nem nyilhat meg `/hu/rolunk` alatt, es egy oldale sem a `/hu/tudastar/...` alatt (ket cim, egy tartalom
 *    duplikalt volna).
 * A nem publikalt vagy ismeretlen oldalt a Medusa 404-gyel adja, az adatreteg `null`-nak olvassa.
 */
async function oldalBetoltese(
  countryCode: string,
  handle: string,
  fajta: TartalomFajta,
): Promise<TartalomOldal> {
  if (!tartalomNyelvE(countryCode)) notFound()
  const oldal = await tartalomHandleAlapjan(decodeHandleParam(handle))
  if (!oldal || oldal.kind !== fajta) notFound()
  return oldal
}

function canonicalCime(countryCode: string, oldal: TartalomOldal): string {
  return oldal.kind === "ARTICLE"
    ? tudastarCikkCanonical(countryCode, oldal.handle)
    : tartalmiOldalCanonical(countryCode, oldal.handle)
}

export async function tartalomMetaadat(
  countryCode: string,
  handle: string,
  fajta: TartalomFajta,
): Promise<Metadata> {
  const oldal = await oldalBetoltese(countryCode, handle, fajta)
  const cim = oldal.seo_title ?? lapCim(oldal.title)
  const leiras =
    oldal.meta_description ??
    leirasSzovegbol(oldal.summary ?? oldal.body_html) ??
    undefined
  const canonical = canonicalCime(countryCode, oldal)
  const og = openGraph({
    cim,
    leiras: leiras ?? "",
    url: canonical,
    locale: localeOf(countryCode),
    // the cover is the page's picture in a shared link; without one no image is given (never the shop's generic one)
    kepek: oldal.cover_image_url ? [oldal.cover_image_url] : undefined,
  })
  return {
    title: cim,
    description: leiras,
    robots: indexelhetoRobots(),
    alternates: { canonical },
    // a Tudastar article is an article for the share card too (`og:type`, `article:published_time`); a standing page stays a website
    openGraph:
      oldal.kind === "ARTICLE"
        ? {
            ...og,
            type: "article",
            ...(oldal.published_at
              ? { publishedTime: oldal.published_at }
              : {}),
          }
        : og,
  }
}

export async function tartalomLap(
  countryCode: string,
  handle: string,
  fajta: TartalomFajta,
) {
  const oldal = await oldalBetoltese(countryCode, handle, fajta)
  const alap = getBaseURL()
  const canonical = `${alap}${canonicalCime(countryCode, oldal)}`
  const morzsa = morzsaLd(
    oldal.kind === "ARTICLE"
      ? [
          { nev: "Tudástár", url: `${alap}/${countryCode}/tudastar` },
          { nev: oldal.title },
        ]
      : [{ nev: oldal.title }],
  )
  return (
    <>
      <JsonLd adat={morzsa} />
      {oldal.kind === "ARTICLE" ? (
        <JsonLd
          adat={cikkLd({
            cim: oldal.title,
            url: canonical,
            leiras: oldal.meta_description ?? oldal.summary,
            kepUrl: oldal.cover_image_url,
            megjelent: oldal.published_at,
            frissitve: oldal.updated_at,
            alapUrl: alap,
          })}
        />
      ) : null}
      <TartalomOldalSablon
        oldal={oldal}
        locale={localeOf(countryCode)}
        a2={a2Aktiv(process.env)}
      />
    </>
  )
}
