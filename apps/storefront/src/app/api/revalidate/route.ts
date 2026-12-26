import { timingSafeEqual } from "node:crypto"
import { revalidateTag } from "next/cache"
import { NextResponse, type NextRequest } from "next/server"

import { szerkezetUjraolvasas } from "@lib/szerver/katalogus-szerkezet"

/**
 * A KIRAKAT GYORSITOTARANAK URITESE ARVALTOZASKOR (kartya 2d22116c; Balazs
 * 2026-10-06 22:05 UTC, „Mehet a 2,7,6,8”, csak teszt kirakat).
 *
 * A termek-lekeres `force-cache` (`lib/data/products.ts`), tehat a vevo addig
 * a regi arat latja, amig valami nem uriti -- eddig csak egy uj telepites. A
 * backend az ar-modul esemenyere (`pricing.price.*`) ezt az utat hivja, es a
 * KOZOS `products` cimke (`getCacheOptions`) egy hivassal minden latogato
 * bejegyzeset uriti.
 *
 * VEDELEM: a `STOREFRONT_REVALIDATE_SECRET` az `x-revalidate-secret`
 * fejlecben, allando ideju osszevetessel. Titok nelkul az ut NINCS (404), es
 * csak az engedelyezett cimke urithato: kivulrol barmit urito vegpont
 * tulterhelesi eszkoz lenne.
 *
 * `/api` alatt all, tehat a middleware orszagkod-atiranyitasa nem er hozza.
 */
export const dynamic = "force-dynamic"

// `redirects`: a régi címek listája (SEO P0 PR 7c); a backend a lista írásakor hívja
// `homepage-content`: a kezdolap szerkesztheto tartalma; a backend az OS mentesekor hivja
// `brands`: a markalista es a markaoldalak; a backend a marka- es a termek-marka irasakor hivja
// `customer-texts`: az OS-ben atirt vevoi szovegek (kartya 7bfca4eb); a backend a Vevoi szovegek mentesekor hivja
// `categories`: a kategoriafa es a kategoria-oldalak (kartya adf9ee85); az OS a kategoria-mentes es -vetites utan hivja
// `gift-card-designs`: az ajandekkartya dizajnjai (fc2b3d19 S3); a backend az OS dizajn-mentesekor hivja
export const URITHETO_CIMKEK = [
  "products",
  "redirects",
  "homepage-content",
  "brands",
  "customer-texts",
  "categories",
  "gift-card-designs",
] as const

/** At most this long does a drop of `categories` wait for the structure (a read takes about two seconds). */
const SZERKEZET_VARAS_MS = 5_000

const egyezik = (kapott: string | null, vart: string) => {
  const kodolo = new TextEncoder()
  const a = kodolo.encode(kapott ?? "")
  const b = kodolo.encode(vart)
  // a hossz osszevetese elott is allando ido: a rovidebbet kiparnazzuk
  const parnazott = new Uint8Array(b.length)
  parnazott.set(a.subarray(0, b.length))
  return timingSafeEqual(parnazott, b) && a.length === b.length
}

export async function POST(request: NextRequest) {
  const titok = process.env.STOREFRONT_REVALIDATE_SECRET?.trim()
  if (!titok) return new NextResponse(null, { status: 404 })
  if (!egyezik(request.headers.get("x-revalidate-secret"), titok))
    return NextResponse.json({ message: "unauthorized" }, { status: 401 })

  let torzs: { tags?: unknown } = {}
  try {
    torzs = await request.json()
  } catch {
    return NextResponse.json({ message: "invalid body" }, { status: 400 })
  }
  const kert = Array.isArray(torzs.tags) ? torzs.tags : []
  const cimkek = URITHETO_CIMKEK.filter((cimke) => kert.includes(cimke))
  if (!cimkek.length || cimkek.length !== kert.length)
    return NextResponse.json(
      { message: `csak ezek uríthetők: ${URITHETO_CIMKEK.join(", ")}` },
      { status: 400 },
    )

  /*
    A CATEGORY CHANGE READS THE CATALOGUE'S STRUCTURE AGAIN, BEFORE the pages are dropped: a page made in between would keep the old
    counts for its five minutes. The wait is capped (the backend gives up after ten seconds), and a failed read does not stop the drop.
  */
  if (cimkek.includes("categories"))
    await Promise.race([
      szerkezetUjraolvasas().catch((hiba) =>
        console.error("[revalidate] catalogue structure:", hiba),
      ),
      new Promise((kesz) => setTimeout(kesz, SZERKEZET_VARAS_MS)),
    ])

  /*
    route handler: az `updateTag` csak szerver-akcióban él; az azonnali lejárat (`expire: 0`) a Next 15 egyargumentumú `revalidateTag`-jének viselkedése.
    `categories` IS THE EXCEPTION (card a0f0f728): "max" keeps the old copy until a new one renders. Expired, a failing backend
    turned every page into a 500 (the header reads the categories too). The first request after a drop still gets the old copy,
    the next one the new.
  */
  for (const cimke of cimkek)
    revalidateTag(cimke, cimke === "categories" ? "max" : { expire: 0 })
  return NextResponse.json({ revalidated: cimkek })
}
