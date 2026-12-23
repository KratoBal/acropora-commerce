import { HttpTypes } from "@medusajs/types"

import { VasarlasProvider } from "@modules/products/components/vasarlas/allapot"

/**
 * A VASARLASI ALLAPOT KERETE: a vazas lapon a terv NEGY doboza kulon-kulon olvassa ugyanazt a vasarlasi allapotot, ezert a provider
 * mind a negy folott all.
 *
 * A LAP TERMEKET KAPJA, NEM KERDEZ (2026-12-23, kartya bcc3abed). Eddig itt egy masodik lekerdezes allt, mert a lap mezolistaja nem
 * kerte a szamolt arat es a keszletet; a `TERMEKLAP_FIELDS` ma mindent kér, amit ez a keret olvas (`termeklap-fields.spec.ts` orzi).
 */
export default function VasarlasKeret({
  product,
  valtozatId,
  children,
}: {
  product: HttpTypes.StoreProduct
  /** A cimbol jovo valtozat (FE-7 3. resz, `_v` belso ut). */
  valtozatId?: string
  children: React.ReactNode
}) {
  return (
    <VasarlasProvider product={product} valtozatId={valtozatId}>
      {children}
    </VasarlasProvider>
  )
}
