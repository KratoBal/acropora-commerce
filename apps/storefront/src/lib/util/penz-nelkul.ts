import { lemondott, vegosszeg } from "./lemondott-rendeles"
import type { UzletiAllapot } from "./rendelesek"

/**
 * LEMONDOTT RENDELÉS, AMIN PÉNZ NEM MOZGOTT (kártya f1e2f861): 100%-os kupon vagy pontbeváltás fedezte az egészet. A lapon
 * "Lemondva" áll, fizetési sor és visszatérítési mondat nélkül.
 *
 * A TÉTELEKBŐL SZÁMOL, NEM A VÉGÖSSZEGBŐL ÉS NEM A FIZETÉSI ÁLLAPOTBÓL: a lemondás a kifizetett rendelés végösszegét is
 * nullára hozza (visszatérítő jóváírás-sor), és a Medusa a 0 Ft-os gyűjtőt "captured"-nek mondja (teszt bolt, #336:
 * "kifizetve"). A kérdés az, volt-e valaha fizetendő: tételek + szállítás a kupon UTÁN, mínusz a pontok. Az ajándékkártyás
 * rendelésnek saját mondata van (`kartyara_vissza`), az itt nem számít.
 */
export function penzNelkulLemondott(rendeles: {
  lemondott: boolean
  fizetesiAllapot: string | null | undefined
  /** a tételek és a szállítási módok összege a kupon után */
  osszegek: (number | null | undefined)[]
  pontok: number
  ajandekkartya: number
}): boolean {
  const { lemondott, fizetesiAllapot, osszegek, pontok, ajandekkartya } =
    rendeles
  if (!lemondott || ajandekkartya > 0 || !osszegek.length) return false
  // egy ismeretlen összegből nem következik, hogy nem volt fizetendő
  if (!osszegek.every((x) => typeof x === "number")) return false
  if (fizetesiAllapot?.endsWith("refunded")) return false
  // egész forintra: az összegzett érték egy hajszállal eltérhet a nullától
  return (
    Math.round(osszegek.reduce<number>((o, x) => o + Number(x), 0) - pontok) ===
    0
  )
}

type FiokRendeles = {
  status?: string | null
  total?: number | null
  payment_status?: string | null
  items?: { total?: number | null }[] | null
  shipping_methods?: { total?: number | null; amount?: number | null }[] | null
  credit_lines?:
    | ({
        reference?: string | null
        amount?: number | string | null
      } | null)[]
    | null
}
type FiokAllapot =
  | Pick<UzletiAllapot, "status" | "gift_card" | "points_credit">
  | null
  | undefined

/**
 * A fiók rendelés-objektumából: mi állt a sorain, és mit fizetett pont vagy ajándékkártya. Az adatlapé hozza a `credit_lines`
 * sorokat; a listáé NEM (a Medusa listája ezt a mezőt szó nélkül kidobja), ott a két összeg a bolt üzleti állapotával jön.
 */
const osszetevok = (rendeles: FiokRendeles, allapot: FiokAllapot) => {
  const levonas = (reference: string) =>
    (rendeles.credit_lines ?? [])
      .filter((s) => s?.reference === reference)
      .reduce((o, s) => o + Number(s?.amount ?? 0), 0)
  return {
    osszegek: [
      ...(rendeles.items ?? []).map((t) => t.total),
      ...(rendeles.shipping_methods ?? []).map((m) => m.total ?? m.amount),
    ],
    pontok: rendeles.credit_lines
      ? levonas("loyalty_points")
      : (allapot?.points_credit ?? 0),
    ajandekkartya: rendeles.credit_lines
      ? levonas("gift_card")
      : (allapot?.gift_card ?? 0),
  }
}

export const rendelesPenzNelkulLemondott = (
  rendeles: FiokRendeles,
  allapot: FiokAllapot,
): boolean =>
  penzNelkulLemondott({
    lemondott: lemondott(rendeles.status === "canceled", allapot?.status),
    fizetesiAllapot: rendeles.payment_status,
    ...osszetevok(rendeles, allapot),
  })

/** A végösszeg a fiókban, a lemondotté a soraiból (`lemondott-rendeles.ts`). */
export const rendelesVegosszeg = (
  rendeles: FiokRendeles,
  allapot: FiokAllapot,
): number =>
  vegosszeg({
    canceled: rendeles.status === "canceled",
    total: rendeles.total,
    ...osszetevok(rendeles, allapot),
  })

/**
 * A címke egy lemondott rendelésen: "Lemondva" az üzleti állapot helyett, ha pénz nem mozgott rajta, vagy ha a rendelést a
 * Medusában lemondták, és az üzleti állapota ott maradt, ahol volt ("Beérkezett"; kártya 73146abe). A "Sikertelenül lezárt" marad.
 */
export const lemondvaCimke = (
  rendeles: { status?: string | null },
  allapot: UzletiAllapot | null,
  penzNelkul: boolean,
): UzletiAllapot | null =>
  penzNelkul ||
  (rendeles.status === "canceled" &&
    allapot?.status !== "closed_unsuccessfully")
    ? {
        order_id: "",
        updated_at: "",
        ...allapot,
        status: "cancelled",
        label: "",
        payment_kind: null,
      }
    : allapot
