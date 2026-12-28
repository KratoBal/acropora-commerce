import { translator, type Translate } from "@lib/i18n/dictionary"
import type { Locale } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import { KosarDarab } from "./kosar-darab"

/**
 * A KOSAR-HIVATKOZAS A FEJLECBEN -- EGY HELYEN, KET HIVOVAL.
 *
 * === MIERT KOZOS ===
 *
 * Ugyanez a gomb KET helyen allt betuere azonos alakban: a `CartDropdown`-ban
 * a valodi darabszammal, es a `nav/index.tsx` `Suspense` tartalekaban nullaval.
 * Ket masolat ugyanarra elobb-utobb elcsuszik, es itt a csuszas RITKAN
 * latszana: a tartalek csak a betoltes elso pillanataiban all a lapon.
 *
 * === A MOBIL ALAK: CSUPASZ SZAM ===
 *
 * A tervlap mobil kerete (390 pixel) NEM a "Kosár · N" rovidebb valtozatat
 * mutatja, hanem CSAK A SZAMOT -- a "Kosár" szo teljesen eltunik. Asztalin
 * viszont ott all. (picasso leirasa a terv mobil szakaszarol, 2026-09-09;
 * forras: `Termekoldal Technika.dc.html`.)
 *
 * === A TORESPONT NEM TALALGATAS ===
 *
 * A `lg` (1024 pixel) az, ahol MAGA A TERMEKLAP egy oszlopbol kettobe valt
 * (`lap-vaz/index.tsx`: `lg:grid-cols-[minmax(0,1fr)_452px]`, mellette
 * `max-lg:flex-col`). Ugyanaz a hatar tehat, amit a lap mar hasznal, nem egy
 * masodik "mobil" fogalom. Merve a kirakatban: `lg:` 56 helyen all, a tobbi
 * alapertelmezett toresponthoz kepest ez a bevett.
 *
 * A "Kosár" szo `aria-hidden`, es a hivatkozas `aria-label`-t kap: a
 * FELOLVASO igy MINDKET meretben teljes mondatot hall, a szem viszont
 * mobilon csak a szamot latja. Enelkul a mobil alak egy magaban allo szam
 * lenne, aminek semmi nem mondja meg a jelenteset.
 */
export const kosarFelirat = (darab: number, t: Translate = translator("hu")) =>
  t("header.cart.aria", { count: darab })

export const KosarLink = ({
  darab,
  locale = "hu",
  osszeg,
  betoltve = false,
}: {
  darab: number
  /** Megjott-e mar a kosar (a darabszam valtozasa csak ezutan pottyen); a fejlec tartaleka nem kap ilyet. */
  betoltve?: boolean
  /** A lap nyelve (az elso utvonal-szegmensbol); alapertek magyar. */
  locale?: Locale
  /**
   * A KOSAR OSSZEGE a gomb mellett (az A v2 fejlec, a mockup "0 Ft"): kesz, formazott szoveg, asztalon latszik, mobilon nem. Hianyzik: a gomb valtozatlan (a regi fejlec).
   * A hivo a dropdown sajat reszosszegebol kepzi (the cart menu subtotal), tehat a ket szam nem valhat szet.
   */
  osszeg?: string
}) => {
  const t = translator(locale)
  // AZ A v2 FEJLEC GOMBJA (Picasso 2026-12-14): taska-jel, a darabszam kerek jelvenyben (`--count-bg`: a feher 13 px szoveg ezen 4,55:1, a fo narancson csak 3,28), az osszeg a szamok betujeben.
  // A felolvaso ugyanazt a teljes mondatot kapja (`aria-label`, a #1012-es megoldas), a lathato resz aria-hidden.
  if (osszeg) {
    return (
      <LocalizedClientLink
        className="flex items-center gap-2.5 text-nav"
        href="/cart"
        aria-label={`${kosarFelirat(darab, t)} · ${osszeg}`}
        data-testid="nav-cart-link"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 7h12l-1 13H7L6 7z" />
          <path d="M9 7a3 3 0 0 1 6 0" />
        </svg>
        <KosarDarab darab={darab} betoltve={betoltve} />
        {/* the space keeps the two numbers apart in the text a checker (and a copy) reads: without it "2" and
            "12 500 Ft" read "212 500 Ft", which is not in the name (label-content-name-mismatch). A flex row
            draws nothing for it. */}{" "}
        <span
          aria-hidden="true"
          className="hidden font-num small:inline"
          data-testid="nav-cart-osszeg"
        >
          {osszeg}
        </span>
      </LocalizedClientLink>
    )
  }
  return (
    /*
    P1b (2026-09-29): A FIGMA FEJLEC-FRAME-JEI SZERINT egy felirat, nem doboz:
    "Kosár 0", 13 pixel, 600-as suly, a mod cimszineben (234:38, 201:7). Mobilon
    csak a darabszam all (196:10, 226:129). A felolvaso tovabbra is a teljes
    "Kosár · N" alakot kapja.

    AZ URES KOSAR MOBILON HALVANY (2026-09-29, a kanonikus 220:3 szerint): ott
    a "0" a mod szovegszineben all (220:10), mig a 226:129 "1"-e a cimszinben.
    Asztalon a "Kosár 0" is cimszinu (217:61), tehat a kulonbseg csak mobilon el.
  */
    <LocalizedClientLink
      className={
        "flex items-center text-[13px] font-medium leading-[17px] small:font-semibold " +
        (darab === 0
          ? "text-acr-mode-text small:text-acr-mode-heading"
          : "text-acr-mode-heading")
      }
      href="/cart"
      aria-label={
        osszeg
          ? `${kosarFelirat(darab, t)} · ${osszeg}`
          : kosarFelirat(darab, t)
      }
      data-testid="nav-cart-link"
    >
      <span aria-hidden="true" className="hidden small:inline">
        {t("header.cart.label")}&nbsp;
      </span>
      <span aria-hidden="true">{darab}</span>
      {osszeg ? (
        <span
          aria-hidden="true"
          className="ml-2 hidden small:inline"
          data-testid="nav-cart-osszeg"
        >
          {osszeg}
        </span>
      ) : null}
    </LocalizedClientLink>
  )
}
