"use server"

import { sdk } from "@lib/config"
import { hibaAllapota } from "@lib/util/kedvezmeny-uzenet"
import { getPublicCacheOptions } from "./cookies"

const FRISSITES_MP = 300

export type TartalomFajta = "ARTICLE" | "PAGE"

/** A tartalmi oldal listaalakja (`GET /store/content-pages`, torzs nelkul). */
export type TartalomListaElem = {
  kind: TartalomFajta
  handle: string
  title: string
  summary: string | null
  cover_image_url: string | null
  cover_image_alt: string | null
  published_at: string | null
  updated_at: string | null
}

/** Egy tartalmi oldal torzzsel (`GET /store/content-pages/:handle`). */
export type TartalomOldal = TartalomListaElem & {
  seo_title: string | null
  meta_description: string | null
  body_html: string
}

const opciok = async () => ({
  method: "GET" as const,
  next: {
    ...(await getPublicCacheOptions("content-pages")),
    revalidate: FRISSITES_MP,
  },
})

/**
 * A publikalt tartalmi oldalak torzs nelkul, legujabb elol (a Tudastar lista: `kind` ARTICLE; a sitemap: mind). Egy hiba tovabbmegy,
 * hogy egy atmeneti Medusa-hiba ne keruljon "nincs cikk" alakban a gyorsitotarba.
 */
export async function tartalomLista(
  kind?: TartalomFajta,
): Promise<TartalomListaElem[]> {
  const { content_pages } = await sdk.client.fetch<{
    content_pages: TartalomListaElem[]
  }>(`/store/content-pages${kind ? `?kind=${kind}` : ""}`, await opciok())
  return content_pages ?? []
}

/**
 * Egy oldal a handle-je szerint. A `null` CSAK a 404 (ismeretlen vagy nem publikalt); minden mas hiba tovabbmegy, a marka- es a valogatas-oldal
 * szabalya szerint (#538 E).
 */
export async function tartalomHandleAlapjan(
  handle: string,
): Promise<TartalomOldal | null> {
  try {
    const { content_page } = await sdk.client.fetch<{
      content_page: TartalomOldal
    }>(`/store/content-pages/${encodeURIComponent(handle)}`, await opciok())
    return content_page ?? null
  } catch (hiba) {
    if (hibaAllapota(hiba) === 404) return null
    throw hiba
  }
}
