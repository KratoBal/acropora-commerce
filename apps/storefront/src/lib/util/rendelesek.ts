import { translator, type Key, type Translate } from "@lib/i18n/dictionary"
import { DEFAULT_LOCALE, type Locale } from "@lib/i18n/locale"
import type { GuestPaymentKind } from "@lib/util/guest-order"
import type { Visszajaro } from "@lib/util/visszajaro"
import {
  fizetesiHelyzet,
  type FizetesiHelyzet,
} from "@lib/util/fizetesi-helyzet"

/**
 * A FIOK RENDELESEI (P5, 249:3; mobilon 249:204): csoportositas, cimkek,
 * datum. Tiszta fuggvenyek; a lekeres a `lib/data/orders.ts`-ben van.
 *
 * Az uzleti allapot a #410 bolti utvonalabol jon
 * (`GET /store/customers/me/order-business-statuses`), a valasz alakja a
 * backend `customer-business-statuses.ts` fajljabol merve:
 * `{ business_statuses: [{ order_id, status, label, updated_at }] }`.
 */
export type UzletiAllapot = {
  order_id: string
  status: string
  label: string
  updated_at: string
  /**
   * a fizetes fajtaja a vendeg-lap szabalyaval (`guestPaymentKind`, commerce #891, #894); regi bolt-valaszbol hianyzik, akkor a
   * nyers fizetesi allapot marad
   */
  payment_kind?: GuestPaymentKind | null
  /**
   * amit ajandekkartya es pont fizetett, ha volt: a rendelesek LISTAJA nem kapja a `credit_lines` sorokat (a Medusa listajan
   * nincs ilyen mezo), ezert innen tudja; egy rendelesnel a sorok a rendelesen vannak
   */
  gift_card?: number
  points_credit?: number
  /** lemondott rendelésen: mi jár vissza, fizetőeszközönként, és megtörtént-e (`visszajaro.ts`); régi bolt-válaszból hiányzik */
  refunds?: Visszajaro[]
}

type Rendeles = { id: string; created_at?: string | Date | null }

export type RendelesSor<T extends Rendeles> = {
  rendeles: T
  allapot: UzletiAllapot | null
}

const LEZART = new Set(["closed", "closed_unsuccessfully"])

/**
 * NYITOTT ES KORABBI (249:37): a ket lezart allapot (Megrendelés lezárva,
 * Sikertelenül lezárt rendelés) a "Korábbi rendelések" ala kerul, minden mas
 * felul, nagy kartyan. Allapot nelkuli rendeles NYITOTTNAK szamit: nem tudjuk,
 * hogy lezarult, es egy ismeretlen allapotu rendelest nem sullyesztunk el.
 */
export function rendelesCsoportok<T extends Rendeles>(
  rendelesek: readonly T[],
  allapotok: readonly UzletiAllapot[],
): { nyitott: RendelesSor<T>[]; korabbi: RendelesSor<T>[] } {
  const szerint = new Map(allapotok.map((a) => [a.order_id, a]))
  const sorok = rendelesek.map((rendeles) => ({
    rendeles,
    allapot: szerint.get(rendeles.id) ?? null,
  }))
  return {
    nyitott: sorok.filter((s) => !s.allapot || !LEZART.has(s.allapot.status)),
    korabbi: sorok.filter((s) => s.allapot && LEZART.has(s.allapot.status)),
  }
}

/**
 * A cimke kinezete (249:41, 249:74): nyitott allapot rez keret es szoveg; a
 * teljesitett zold keret (a keret sajat szine, a Foundations palettaban nincs
 * zold); a sikertelenul lezart semleges (a keretben nincs ilyen minta).
 */
export function allapotFajta(
  status: string,
): "nyitott" | "teljesitve" | "sikertelen" {
  if (status === "closed") return "teljesitve"
  if (status === "closed_unsuccessfully" || status === "cancelled")
    return "sikertelen"
  return "nyitott"
}

/**
 * A DATUM A LAP NYELVEN: a magyar alak "2026. szeptember 28.", az angol
 * ("en-GB") "28 September 2026"; az idozona mindket nyelven Budapest.
 */
const DATUM_NYELV: Record<Locale, string> = { hu: "hu-HU", en: "en-GB" }
const HONAP = (locale: Locale) =>
  new Intl.DateTimeFormat(DATUM_NYELV[locale], {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Europe/Budapest",
  })
const ROVID = (locale: Locale) =>
  new Intl.DateTimeFormat(DATUM_NYELV[locale], {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Europe/Budapest",
  })

/** "2026. szeptember 28." (asztal, 249:45), angolul "28 September 2026" */
export function rendelesDatum(
  ido: string | Date | null | undefined,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (!ido) return ""
  return HONAP(locale).format(new Date(ido))
}

/** "2026. 09. 28." (mobil, 249:222), angolul "28/09/2026" */
export function rendelesDatumRovid(
  ido: string | Date | null | undefined,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (!ido) return ""
  return ROVID(locale).format(new Date(ido))
}

/** A rendelesszam: a Medusa sorszama. A keret "ACR-2026-…" alakja nincs meg. */
export function rendelesSzam(displayId: number | string | null | undefined) {
  return displayId === null || displayId === undefined ? "" : `#${displayId}`
}

const FIZETES: Record<string, Key> = {
  not_paid: "account.paymentStatus.not_paid",
  awaiting: "account.paymentStatus.awaiting",
  authorized: "account.paymentStatus.authorized",
  partially_authorized: "account.paymentStatus.partially_authorized",
  captured: "account.paymentStatus.captured",
  partially_captured: "account.paymentStatus.partially_captured",
  partially_refunded: "account.paymentStatus.partially_refunded",
  refunded: "account.paymentStatus.refunded",
  canceled: "account.paymentStatus.canceled",
  requires_action: "account.paymentStatus.requires_action",
}

/**
 * A FIOK FIZETESI FELIRATA, a kozos fizetesi helyzetbol (`fizetesi-helyzet.ts`; commerce #891, #894, #896, #898). A feloldott
 * zarolas, az utanvet es a bolti fizetes sajat szot kap; a lezart rendelesen a zarolas-szo nem all; minden mas a nyers felirat
 * ("fizetésre vár" az atutalasra, a linkre es az ismeretlen fajtara is: a lista egy allapot-szot var).
 */
const FIOK_KULCS: Partial<Record<FizetesiHelyzet, Key | "">> = {
  feloldott: "account.paymentStatus.awaitingRelease",
  atvetelkor: "account.paymentStatus.onDelivery",
  boltban: "account.paymentStatus.atStore",
  lezart_zarolas: "",
  eloleg_beerkezett: "account.paymentStatus.advanceReceived",
  nincs_fizetendo: "account.paymentStatus.captured",
  kartyara_vissza: "account.paymentStatus.returnedToGiftCard",
}

/**
 * A Medusa fizetesi allapota a lap nyelven (alapbol magyarul), a fizetes fajtaja szerint; ismeretlen ertekre ures. `uzleti`: a
 * rendeles uzleti allapota; lezart rendelesen a zarolas-szo (authorized, partially_authorized) nem jelenik meg (acrobot 60944).
 */
export function fizetesiAllapot(
  status: string | null | undefined,
  t: Translate = translator(DEFAULT_LOCALE),
  kind: GuestPaymentKind | null = null,
  uzleti: string | null = null,
  vegosszeg: number | null = null,
  rendeles: { ajandekkartya?: boolean; lemondott?: boolean } = {},
): string {
  const helyzet = fizetesiHelyzet(status, kind, uzleti, vegosszeg, rendeles)
  const sajat = helyzet ? FIOK_KULCS[helyzet] : undefined
  const kulcs = sajat ?? (status ? FIZETES[status] : undefined)
  return kulcs ? t(kulcs) : ""
}

/**
 * AZ UZLETI ALLAPOT FELIRATA A LAP NYELVEN. A hatter a magyar cimkeet is
 * kuldi (`label`); az ismert allapotokat a szotarbol vesszuk (a felirat a lap
 * nyelven all), egy ISMERETLEN allapot (a hatter kesobb ujat vehet fel) a
 * hatter sajat cimkejet kapja, nem kerul el.
 */
const UZLETI_ALLAPOT: Record<string, Key> = {
  pending_processing: "account.orderStatus.pending_processing",
  confirmed: "account.orderStatus.confirmed",
  stocking: "account.orderStatus.stocking",
  out_for_delivery: "account.orderStatus.out_for_delivery",
  ready_for_pickup: "account.orderStatus.ready_for_pickup",
  closed: "account.orderStatus.closed",
  closed_unsuccessfully: "account.orderStatus.closed_unsuccessfully",
  // nem a bolt allapota: a penz nelkul lemondott rendelest a lap irja at erre (`penzNelkulLemondott`)
  cancelled: "account.orderStatus.cancelled",
}

export function allapotFelirat(
  allapot: UzletiAllapot,
  t: Translate = translator(DEFAULT_LOCALE),
): string {
  const kulcs = UZLETI_ALLAPOT[allapot.status]
  return kulcs ? t(kulcs) : allapot.label
}

/**
 * EGY LEADÁSBÓL KÉT RENDELÉS (P4-2, Balázs 2026-09-29): a vegyes kosár a
 * kiszállított és egy bolti átvételes rendelés lesz, és a háttér a kettőt
 * mindkét irányban összeköti a metadatában (`split-completion.ts`). A vevő
 * mindkettőt látja; a kártya és a visszaigazolás megnevezi a párját.
 */
export const BOLTI_RENDELES_KULCS = "acropora_pickup_order_id"
export const FO_RENDELES_KULCS = "acropora_parent_order_id"

export type KapcsoltRendeles = {
  id: string
  /** Igaz, ha a PÁR a bolti átvételes rendelés. */
  bolti: boolean
}

export function kapcsoltRendeles(
  metadata: Record<string, unknown> | null | undefined,
): KapcsoltRendeles | null {
  const bolti = metadata?.[BOLTI_RENDELES_KULCS]
  if (typeof bolti === "string" && bolti) return { id: bolti, bolti: true }
  const fo = metadata?.[FO_RENDELES_KULCS]
  if (typeof fo === "string" && fo) return { id: fo, bolti: false }
  return null
}

/** "Egy leadásból: #13, bolti átvétel" -- a pár száma és a fajtája, a lap nyelven. */
export function kapcsoltFelirat(
  displayId: number | string | null | undefined,
  bolti: boolean,
  t: Translate = translator(DEFAULT_LOCALE),
): string {
  return t("account.orders.pairLine", {
    number: rendelesSzam(displayId),
    kind: t(
      bolti ? "account.orders.pairPickup" : "account.orders.pairDelivery",
    ),
  })
}
