/**
 * A TERMEKLAP KESZLET-JELE, TISZTA SZABALYKENT (kartya 99a83bee). A bolt hattere ugyanezt mondja a csevegonek (`apps/backend/src/workflows/utils/sutyerak/offers.ts`), es a
 * ket alkalmazas nem hivhatja egymast: a hatter tesztje EZT a fajlt olvassa be, es minden esetben osszeveti a sajatjaval. Ezert nem hivatkozhat `@lib/...` utra.
 */
type KeszletValtozat = Parameters<typeof variantPurchasable>[0] &
  NonNullable<Parameters<typeof variantPriced>[0]>

/** "Raktaron", "Rendelheto", "Nincs raktaron", vagy ar nelkul "Jelenleg nem rendelheto". Tobb valtozatnal: van-e kozottuk olyan. */
export type KeszletJel = "raktaron" | "rendelheto" | "nincs" | "nincs-ar"

export function keszletJelOf(valtozatok: KeszletValtozat[]): KeszletJel {
  if (!valtozatok.some(variantPurchasable)) return "nincs"
  if (!valtozatok.some(variantPriced)) return "nincs-ar"
  // akit a bolt nem kovet, az sosem "Raktaron": nincs szam, amibol mondhatna
  return valtozatok.some(
    (v) => v.manage_inventory && (v.inventory_quantity ?? 0) > 0,
  )
    ? "raktaron"
    : "rendelheto"
}

/**
 * A SAV GOMBJA VALTOZAT NELKUL KERDEZ, ES EZ NEM PONTATLANSAG.
 *
 * === A MERT HIBA, AMI EZT ELOHOZTA (picasso talalta, acrobot merte vissza,
 * 2026-09-08, kartya 415f455c) ===
 *
 * Az `acropora-austea-tricolor` lapjan a fo oszlop mar a "Hasonló példányok
 * megnézése" gombot mutatta (ELADVA ag), az also ragados savban viszont AKTIV,
 * rez hatteru "Kosárba" allt. Egy peldany, amibol EGY darab van es elkelt, ket
 * kulonbozo dolgot mondott ugyanazon a lapon.
 *
 * Visszamerve a kiszolgalt lapon (2026-09-08): a "Kosárba" ketszer szerepel a
 * HTML-ben, mind a ketto a sav ugro linkje, es a metaadatban ott all a
 * `unique_piece: "true"`.
 *
 * === MIERT VALTOZAT NELKUL, HOLOTT A FO OSZLOP A VALASZTOTT VALTOZATOT NEZI ===
 *
 * A sav gombja NEM kosarba tesz, hanem A VALASZTORA UGRIK (acrobot dontese,
 * 14504). Ezert a helyes kerdes nem az, hogy a most valasztott valtozat
 * megveheto-e, hanem hogy a valaszto vezet-e BARHOVA: ha egyetlen valtozat sem
 * megveheto, akkor a valasztas nem tud ezen valtoztatni, tehat a "Kosárba"
 * felirat MINDEN valasztas mellett hamis.
 *
 * Ugyanaz az alak, mint az arnal: a sav a `ProductPrice` VALTOZAT NELKULI
 * alakjat mutatja, mert a vevo a savot akkor latja, amikor a valasztotol mar
 * elgorgetett.
 *
 * === A SZABALY BETU SZERINT UGYANAZ, MINT A FO OSZLOPE ===
 *
 * A harom feltetel az `allapot.tsx` `inStock` szamitasabol jon, valtoztatas
 * nelkul. Ha az ott valaha modosul, ennek is modosulnia kell: a ket helyen allo
 * EGY szabaly az a hibafajta, amit a lapunk kulon nevesit.
 */
export function variantPurchasable(variant: {
  manage_inventory?: boolean | null
  allow_backorder?: boolean | null
  inventory_quantity?: number | null
}): boolean {
  if (!variant.manage_inventory) return true
  if (variant.allow_backorder) return true
  return (variant.inventory_quantity || 0) > 0
}

/**
 * VAN-E A VALTOZATNAK ARA A BOLTBAN. Ar nelkuli valtozatot a Medusa nem enged a kosarba ("do not have a price"), tehat a
 * lap sem kinalhatja. Ugyanaz a feltetel, mint az ar kiirasae (`getPricesForVariant`): a hianyzo, a `null` es a nulla osszeg
 * egyarant "nincs ar". A keszlettol fuggetlen, ezert kulon kerdes, nem az `Availability` egyik erteke.
 */
export function variantPriced(
  variant:
    | { calculated_price?: { calculated_amount?: number | null } | null }
    | null
    | undefined,
): boolean {
  return !!variant?.calculated_price?.calculated_amount
}
