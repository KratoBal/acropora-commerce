import { translator, type Key, type Translate } from "@lib/i18n/dictionary"

/**
 * AZ UTANVET ALCIME A KIVALASZTOTT SZALLITASI MODHOZ IGAZODIK (Balazs 2026-12-14 11:52 UTC, OS szal; acrobot 72080, 72081, kartya cd3f0912): az "Utanvet" felirat onmagaban nem mondja meg, MIVEL es
 * HOL fizet a vevo atvetelkor. A szoveg a valasztott mod adatabol jon, es csak ott mond konkretumot, ahol az adatunk megkulonbozteti:
 *
 *   Foxpost automata (A-BOX, vagy a nyers "FOXPOST")   bankkartyaval, a Foxpost automatanal
 *   GLS automata (parcel-locker)                       bankkartyaval, a GLS automatanal
 *   GLS csomagpont (parcel-shop)                       a pont sajat `features`-e dont (`acceptsCash`, `acceptsCard`): mindketto / csak kartya / csak keszpenz / egyik sem: semleges. A teszt boltban 2026-12-28-an
 *                                                      46 pont mindkettot, 19 csak kartyat, 2 csak keszpenzt fogadott (acrobot 85097)
 *   GLS hazhozszallitas es nehezaru                    keszpenzzel vagy bankkartyaval, a futarnal
 *   Foxpost Z-BOX / Packeta Z-Pont: a pont sajat `payment_options`-e dont: keszpenz es kartya: "keszpenzzel vagy bankkartyaval a csomagpontban"; csak kartya: "bankkartyaval az automatanal"; mas: semleges
 *   minden mas (nincs kivalasztott mod, MPL, ismeretlen)   semleges: "Fizetes atvetelkor"
 *
 * A "minden mas" SZANDEKOSAN semleges (Balazs: "ha a mi adatunkbol nem kulonboztetheto meg, irj, ne talalgass"). A bolti atvetelnel utanvet nincs (memoria 1201); ott a bolti fizetes felirata dont
 * (`modePayAtStoreLong`). A GLS pont tipusa es a Foxpost pont valtozata a kosar szallitasi modjan all (`data.gls_pickup_point.type`, `data.foxpost_pickup_point.variant`): mérve a teszt boltban 2026-12-14-en, a háttér
 * a saját listájából írja a módra, amikor a pont kiválasztódik, tehát a kosárban megvan.
 */
type SzallitasiMod = { name?: string | null; data?: unknown } | null | undefined

const adat = (mod: SzallitasiMod): Record<string, unknown> =>
  mod?.data && typeof mod.data === "object"
    ? (mod.data as Record<string, unknown>)
    : {}

const mezo = (pont: unknown, nev: string): string | null => {
  if (!pont || typeof pont !== "object") return null
  const ertek = Reflect.get(pont, nev)
  return typeof ertek === "string" ? ertek : null
}

/** A pont fizetesi lehetosegei (`payment_options`: "cash", "card", "link"); ures vagy ismeretlen: ures halmaz. */
function fizetesiLehetosegek(pont: unknown): Set<string> {
  const nyers =
    pont && typeof pont === "object"
      ? Reflect.get(pont, "payment_options")
      : null
  return new Set(
    Array.isArray(nyers)
      ? nyers
          .filter((x): x is string => typeof x === "string")
          .map((x) => x.toLowerCase())
      : [],
  )
}

/** A GLS csomagpont alcime a pont sajat `features`-ebol (a hatter a kivalasztaskor a modra irja). */
function glsPontKulcs(pont: unknown): Key {
  const nyers =
    pont && typeof pont === "object" ? Reflect.get(pont, "features") : null
  const jellemzok = new Set(Array.isArray(nyers) ? nyers : [])
  const keszpenz = jellemzok.has("acceptsCash")
  const kartya = jellemzok.has("acceptsCard")
  if (keszpenz && kartya) return "checkoutPayment.codGlsPont"
  if (kartya) return "checkoutPayment.codGlsPontKartya"
  if (keszpenz) return "checkoutPayment.codGlsPontKeszpenz"
  return "checkoutPayment.codNeutral"
}

export function utanvetAlcimKulcs(mod: SzallitasiMod): Key {
  const d = adat(mod)
  if (d.foxpost_pickup_point) {
    const valtozat = (mezo(d.foxpost_pickup_point, "variant") ?? "")
      .trim()
      .toUpperCase()
    // a Foxpost sajat automatai (A-BOX): Balazs szovege
    if (valtozat === "FOXPOST" || /\bA-?BOX\b/.test(valtozat))
      return "checkoutPayment.codFoxpostAutomata"
    // a Z-BOX es a Z-Pont (Packeta) nem "Foxpost automata" (a prompt szerint): a szoveget a pont SAJAT fizetesi lehetosegei adjak (acrobot 72104; `payment_options`, a Foxpost listajabol)
    const lehetosegek = fizetesiLehetosegek(d.foxpost_pickup_point)
    if (lehetosegek.has("cash") && lehetosegek.has("card"))
      return "checkoutPayment.codCsomagpont"
    if (lehetosegek.has("card") && !lehetosegek.has("cash"))
      return "checkoutPayment.codAutomata"
    return "checkoutPayment.codNeutral"
  }
  if (d.gls_pickup_point) {
    const tipus = mezo(d.gls_pickup_point, "type")
    if (tipus === "parcel-locker") return "checkoutPayment.codGlsAutomata"
    if (tipus === "parcel-shop") return glsPontKulcs(d.gls_pickup_point)
    return "checkoutPayment.codNeutral"
  }
  if (d.mpl_pickup_point) return "checkoutPayment.codNeutral"
  // GLS hazhozszallitas es nehezaru: a mod neve (a mi elnevezesunk) mondja meg, pont nincs
  if (/^GLS\b/i.test(mod?.name ?? "")) return "checkoutPayment.codFutar"
  return "checkoutPayment.codNeutral"
}

export const utanvetAlcim = (
  mod: SzallitasiMod,
  t: Translate = translator("hu"),
): string => t(utanvetAlcimKulcs(mod))
