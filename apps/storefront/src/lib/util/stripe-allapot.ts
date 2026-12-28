import { translator, type Translate } from "@lib/i18n/dictionary"

/**
 * A STRIPE-FIZETES ALLAPOTA A FIZETESI LEPESBEN (a keretek 477:*), egy helyen:
 * a gomb ebbol irja a feliratat, a panel ebbol dont, mit mutat.
 *
 *   alap         a megrendel gomb felirata (`checkoutPayment.placeOrder`)
 *   feldolgozas  "Feldolgozás…", a mezo zarolva, "Fizetés feldolgozása…"
 *   elutasitva   "Próbáld újra", a rogzitett hibamondat
 *   ellenorzes   "Ellenőrzés…", a 3DS utani visszaterites alatt
 */
export type StripeAllapot = "alap" | "feldolgozas" | "elutasitva" | "ellenorzes"

/** A prompt 9. pontja szerint, szo szerint. */
export const ELUTASITOTT_KARTYA =
  "A kártyás fizetés nem sikerült. Próbáld újra, vagy válassz másik fizetési módot."

export const stripeGombFelirat = (
  allapot: StripeAllapot,
  t: Translate = translator("hu"),
): string =>
  allapot === "feldolgozas"
    ? t("checkoutPayment.processing")
    : allapot === "ellenorzes"
      ? t("checkoutPayment.checking")
      : allapot === "elutasitva"
        ? t("checkoutPayment.tryAgain")
        : t("checkoutPayment.placeOrder")

/**
 * A HIBA FAJTAJA DONTI EL, MI LATSZIK:
 *   validation_error  a Stripe a mezoben maga jelzi (a prompt 7. pontja), mi
 *                     nem irjuk ki meg egyszer;
 *   card_error        a bank elutasitotta: a rogzitett mondat es "Próbáld újra";
 *   barmi mas         a Stripe uzenete, ahogy eddig.
 */
export const stripeHibaFajta = (
  hiba: { type?: string } | undefined,
): "validacio" | "elutasitas" | "egyeb" =>
  hiba?.type === "validation_error"
    ? "validacio"
    : hiba?.type === "card_error"
      ? "elutasitas"
      : "egyeb"

/** A bizalmi mondat, szo szerint a prompt 4. pontja szerint. */
export const STRIPE_BIZALMI_SZOVEG =
  "A kártyaadatokat a Stripe biztonságos fizetési rendszere kezeli; az Acropora nem fér hozzá a kártyaadataidhoz."
