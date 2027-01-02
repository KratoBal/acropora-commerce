/**
 * A RENDELES RESZLETEI (P5, 249:96; mobilon 249:252): a fizetesi mod, az
 * osszesito sorai, a termektetelek. Tiszta fuggvenyek a Medusa rendelesebol.
 */
import { isStripeLike, paymentInfoMap } from "@lib/constants"
import {
  ajandekkartyaJovairas,
  type KosarJovairassal,
} from "@lib/util/ajandekkartya"
import { jovairasNeve, pontJovairas } from "@lib/util/husegpont"
import { translator, type Translate } from "@lib/i18n/dictionary"
import { DEFAULT_LOCALE, type Locale } from "@lib/i18n/locale"

type Tetel = {
  id: string
  title?: string | null
  product_title?: string | null
  quantity?: number | null
  total?: number | null
  metadata?: Record<string, unknown> | null
}

type Rendeles = {
  items?: Tetel[] | null
  shipping_methods?:
    | { name?: string | null; total?: number | null; amount?: number | null }[]
    | null
  shipping_total?: number | null
  total?: number | null
  payment_status?: string | null
  status?: string | null
  payment_collections?:
    | {
        payments?: { provider_id?: string | null }[] | null
        payment_sessions?: { provider_id?: string | null }[] | null
      }[]
    | null
  /** az ajándékkártya jóváírása (`ajandekkartyaJovairas`) */
  credit_lines?: KosarJovairassal["credit_lines"]
}

/**
 * A DIJSOR (utanveti kezelesi dij) a backendben `acropora_line_item_kind: fee`
 * jelolest kap (a `cod-fee-line-item.ts` szerint). A Tételek listajaban nem
 * termek, az osszesitoben kulon sor.
 */
export function dijSor(tetel: Pick<Tetel, "metadata">): boolean {
  return tetel.metadata?.acropora_line_item_kind === "fee"
}

export function termekTetelek<T extends Tetel>(rendeles: {
  items?: T[] | null
}): T[] {
  return (rendeles.items ?? []).filter((t) => !dijSor(t))
}

/**
 * A fizetesi mod neve a penztar szotarabol (`paymentInfoMap`: "Utánvét",
 * "Fizetés átvételkor"). Elobb a kesz fizetesbol, utana a munkamenetbol;
 * ismeretlen szolgaltatonal ures, nem a nyers azonosito.
 */
export function fizetesiMod(
  rendeles: Rendeles,
  t: Translate = translator(DEFAULT_LOCALE),
): string {
  const gyujtemeny = rendeles.payment_collections?.[0]
  const szolgaltato =
    gyujtemeny?.payments?.[0]?.provider_id ??
    gyujtemeny?.payment_sessions?.[0]?.provider_id ??
    ""
  // a bolt fizetesi modjai a lap nyelven; a tobbi a szolgaltato neve
  if (isStripeLike(szolgaltato)) return t("checkoutPayment.cardShort")
  if (szolgaltato === "pp_system_default")
    return t("checkoutPayment.modePayAtStore")
  if (szolgaltato === "pp_acropora_cod") return t("checkoutPayment.modeCod")
  if (szolgaltato === "pp_acropora_transfer")
    return t("checkoutPayment.modeTransfer")
  const jovairas = szolgaltato ? null : jovairasNeve(rendeles)
  if (jovairas) return t(jovairas)
  return paymentInfoMap[szolgaltato]?.title ?? ""
}

export type OsszesitoSor = { cimke: string; osszeg: number }

/**
 * Amit a webshop visszateritett penzkent irt jova a vegosszeg ellen (minden jovairas, ami nem ajandekkartya es nem pont).
 * Lemondott rendelesen a vegosszeg a sorokbol szamol, ott nincs mit levonni.
 */
const visszateritettJovairas = (rendeles: Rendeles): number =>
  rendeles.status === "canceled"
    ? 0
    : Math.round(
        (rendeles.credit_lines ?? []).reduce(
          (osszeg, s) =>
            s && s.reference !== "gift_card" && s.reference !== "loyalty_points"
              ? osszeg + Number(s.amount ?? 0)
              : osszeg,
          0,
        ),
      )

/**
 * AZ OSSZESITES SORAI (249:172): Termékek, a dijsorok a sajat cimukkel, a
 * szallitasi mod(ok) a nevukkel. A keret csoportonkenti szallitasi sorai
 * (Foxpost, GLS, Élőállat átvétel) a P4 hattere; itt a Medusa szallitasi
 * modjai allnak, ahogy a rendelesben vannak.
 */
export function osszesitoSorok(
  rendeles: Rendeles,
  t: Translate = translator(DEFAULT_LOCALE),
  locale: Locale = DEFAULT_LOCALE,
): OsszesitoSor[] {
  const termekek = termekTetelek(rendeles).reduce(
    (osszeg, t) => osszeg + (t.total ?? 0),
    0,
  )
  const dijak = (rendeles.items ?? []).filter(dijSor).map((tetel) => ({
    // the COD fee line carries a Hungarian title: outside Hungarian the page names it itself (9e7194e8)
    cimke:
      locale !== DEFAULT_LOCALE &&
      tetel.metadata?.fee_type === "cash_on_delivery"
        ? t("cartPage.codFee")
        : (tetel.title ?? t("account.orderDetails.sumFee")),
    osszeg: tetel.total ?? 0,
  }))
  const szallitas = (rendeles.shipping_methods ?? []).map((m) => ({
    cimke: m.name ?? t("account.orderDetails.sumShipping"),
    osszeg: m.total ?? m.amount ?? 0,
  }))
  // a kártya fizetőeszköz, a végösszeg már nélküle áll: a sora nélkül a tételek nem adják ki a végösszeget
  const kartya = ajandekkartyaJovairas(rendeles)
  const pont = pontJovairas(rendeles)
  const vissza = visszateritettJovairas(rendeles)
  return [
    { cimke: t("account.orderDetails.sumProducts"), osszeg: termekek },
    ...dijak,
    ...szallitas,
    ...(kartya?.osszeg
      ? [{ cimke: t("cartPage.giftCard"), osszeg: -kartya.osszeg }]
      : []),
    ...(pont
      ? [{ cimke: t("guestOrder.pointsLine"), osszeg: -pont.osszeg }]
      : []),
    ...(vissza > 0
      ? [{ cimke: t("guestOrder.refundedLine"), osszeg: -vissza }]
      : []),
  ]
}

/**
 * A vegosszeg cimkeje: "Fizetett összeg" csak akkor, ha a fizetes tenyleg
 * megtortent (a keret ezt irja, 249:188); utanvetnel es fizetesre varva
 * "Végösszeg", kulonben a lap valotlant allitana.
 */
export function vegosszegCimke(
  paymentStatus: string | null | undefined,
  t: Translate = translator(DEFAULT_LOCALE),
): string {
  return t(
    paymentStatus === "captured"
      ? "account.orderDetails.totalPaid"
      : "account.orderDetails.total",
  )
}
