import { kosarTetelUjjlenyomat } from "./kosar-tetelek"
import { mentMegerositest } from "./szallitas-megerosites"

/**
 * TESZT-SEGED (acrobot 75523/75530): a kosarban allo szallitasi mod csak akkor valasztott, ha a vevo megerositette (`szallitas-megerosites`). Aki egy mar kivalasztott modu kosarat rajzol ki, ezzel
 * teszi a modot megerositetve a bongeszo munkamenetben (a kosarhoz kotve). Termelesi kod nem hivja.
 */
export function megerositettKosar<
  K extends { id?: string; shipping_methods?: unknown; items?: unknown },
>(kosar: K): K {
  const modok = kosar.shipping_methods as
    { shipping_option_id?: string }[] | undefined
  const mod = modok?.at(-1)?.shipping_option_id
  if (kosar.id && mod)
    mentMegerositest(
      window.sessionStorage,
      kosar.id,
      mod,
      kosarTetelUjjlenyomat(kosar.items as never),
    )
  return kosar
}
