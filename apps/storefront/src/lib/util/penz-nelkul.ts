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

/** A fiók rendelés-objektumából (a lista és az adatlap ugyanezt kapja). */
export function rendelesPenzNelkulLemondott(
  rendeles: {
    status?: string | null
    payment_status?: string | null
    items?: { total?: number | null }[] | null
    shipping_methods?:
      { total?: number | null; amount?: number | null }[] | null
    credit_lines?:
      | ({
          reference?: string | null
          amount?: number | string | null
        } | null)[]
      | null
  },
  uzleti: string | null | undefined,
): boolean {
  const levonas = (reference: string) =>
    (rendeles.credit_lines ?? [])
      .filter((s) => s?.reference === reference)
      .reduce((o, s) => o + Number(s?.amount ?? 0), 0)
  return penzNelkulLemondott({
    lemondott:
      rendeles.status === "canceled" || uzleti === "closed_unsuccessfully",
    fizetesiAllapot: rendeles.payment_status,
    osszegek: [
      ...(rendeles.items ?? []).map((t) => t.total),
      ...(rendeles.shipping_methods ?? []).map((m) => m.total ?? m.amount),
    ],
    pontok: levonas("loyalty_points"),
    ajandekkartya: levonas("gift_card"),
  })
}

/** A címke állapota egy pénz nélkül lemondott rendelésen: "Lemondva" az üzleti állapot helyett. */
export const lemondvaCimke = (
  allapot: UzletiAllapot | null,
  penzNelkul: boolean,
): UzletiAllapot | null =>
  penzNelkul && allapot
    ? { ...allapot, status: "cancelled", label: "", payment_kind: null }
    : allapot
