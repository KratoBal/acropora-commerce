import { listProducts } from "@lib/data/products"
import { localeOf } from "@lib/i18n/locale"
import { translator } from "@lib/i18n/dictionary"
import { csomagOsszetevok } from "@lib/util/csomag-tartalom"
import { HttpTypes } from "@medusajs/types"
import { kertSorrendben } from "@modules/products/components/related-products/gondozott-kapcsolatok"

import CsomagLista from "./csomag-lista"

/**
 * A CSOMAG-TERMEK TARTALMA A TERMÉKLAPON (K4, card b89be7de). A termék metaadatában álló összetevő-azonosítókat (az OS írja:
 * `unas_package_components`) egy második lekérdezéssel hozza el, mert az összetevő neve és címe a SAJÁT rekordján áll, és ha
 * a csomag mellett nevet tárolnánk, az összetevő átnevezésekor elavulna. A kérés sorrendje a UNAS sorrendje. Ami nem található
 * (még nincs a boltban, vagy nem publikált), kimarad; ha egy sem található, nincs doboz. A nem csomag-termék semmit nem kérdez.
 */
export default async function CsomagTartalom({
  product,
  countryCode,
}: {
  product: HttpTypes.StoreProduct
  countryCode: string
}) {
  const osszetevok = csomagOsszetevok(
    product.metadata as Record<string, unknown> | null,
  )
  if (osszetevok.length === 0) return null

  const azonositok = osszetevok.map((o) => o.id)
  /*
    A DOBOZ OPCIONALIS, A LAP NEM: ha az osszetevok lekerdezese elbukik, a doboz marad el, nem az egesz terméklap hibaoldala (a Suspense
    a hibat nem fogja, es ez a komponens a lap resze; barracuda, #1170). A hiba a naploban latszik.
  */
  const termekek = await listProducts({
    queryParams: {
      id: azonositok,
      limit: azonositok.length,
      fields: "id,handle,title",
    },
    countryCode,
  })
    .then(({ response }) => response.products)
    .catch((hiba: unknown) => {
      console.error(
        `[csomag-tartalom] az osszetevok lekerdezese elbukott (${product.id}): ${hiba instanceof Error ? hiba.message : String(hiba)}`,
      )
      return null
    })
  if (!termekek) return null

  const darab = new Map(osszetevok.map((o) => [o.id, o.qty]))
  const sorok = kertSorrendben(termekek, azonositok).flatMap((termek) =>
    termek.handle && termek.title
      ? [
          {
            qty: darab.get(termek.id) ?? 1,
            handle: termek.handle,
            title: termek.title,
          },
        ]
      : [],
  )

  const t = translator(localeOf(countryCode))
  return <CsomagLista sorok={sorok} cim={t("product.packageContents")} />
}
