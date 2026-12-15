"use client"

import { translator } from "@lib/i18n/dictionary"
import { useLocale } from "@lib/i18n/use-translate"
import { jogiOldal } from "@lib/util/fogyasztobarat"
import LocalizedClientLink from "@modules/common/components/localized-client-link"

import type { SzallitasValtozat } from "./szallitas-valtozat"

/**
 * A TERMEKLAP "SZALLITAS ES GARANCIA" BLOKKJA (kartya b1b25b74, 61f9b067, cd65dc59; Balazs 2026-12-15 14:03 UTC, "mehet ahogy Luca irta"; csak a teszt kirakat). A szoveg a jovahagyott mondatok, szo szerint (korall atadasi lap,
 * acrobot 74279); a jogi tartalom CSAK hivatkozas az ASZF-re, nem fogalmazza ujra.
 *
 * A KORABBI DOA-SOR ("Elo megerkezesi garancia: 2 oran beluli fotos bejelentessel a teljes vetelarat visszateritjuk") HELYET VESZI ATT ez a blokk elo allatnal: az a mondat penzugyi igeret volt, a dontes az ellenkezoje (az atvetel utan
 * nincs elhullasi garancia), es az "elo allat hazhoz" szemlelet sem all (elo allat csak a boltban).
 *
 * VEVOI SZOVEG ES SZAMOK: szallitasi dijat, idot es nyitvatartast ez a blokk NEM ir ki (a diji a Szallitas oldal, az atvetel a fulszoveg); amit nem hagytak jova mondatkent, az nem kerul ide.
 */
export function SzallitasGarancia({
  valtozat,
}: {
  valtozat: SzallitasValtozat
}) {
  const t = translator(useLocale())
  const aszf = (
    <LocalizedClientLink
      href={jogiOldal("aszf")}
      className="underline underline-offset-2"
    >
      {t("product.shipping.aszfShort")}
    </LocalizedClientLink>
  )
  return (
    <div
      className="flex flex-col gap-2 text-[13px]"
      style={{
        marginTop: "16px",
        paddingTop: "16px",
        borderTop: "1px solid var(--terv-keret)",
        color: "var(--terv-szoveg-halvany)",
        lineHeight: "1.55",
      }}
      data-testid="szallitas-garancia"
      data-valtozat={valtozat}
    >
      <b
        className="font-semibold"
        style={{ color: "var(--terv-kiemel-tinta)" }}
        data-testid="szallitas-garancia-cim"
      >
        {valtozat === "eloAllat"
          ? t("product.shipping.liveTitle")
          : t("product.shipping.title")}
      </b>
      {valtozat === "technikai" ? (
        <p data-testid="szallitas-jotallas">
          {t("product.shipping.warrantyLead")}
          <LocalizedClientLink
            href={jogiOldal("aszf")}
            className="underline underline-offset-2"
          >
            {t("product.shipping.aszfLong")}
          </LocalizedClientLink>
          {t("product.shipping.warrantyTail")}
        </p>
      ) : null}
      {valtozat === "vegyszer" ? (
        <p data-testid="szallitas-felbontott">
          {t("product.shipping.openedPackLead")}
          {aszf}
          {t("product.shipping.openedPackTail")}
        </p>
      ) : null}
      {valtozat === "eloAllat" ? (
        <p data-testid="szallitas-elo-allat-sor">
          {t("product.shipping.liveLine")}
          <a
            href="#eloallat-szallitas"
            className="underline underline-offset-2"
          >
            {t("product.shipping.liveLink")}
          </a>
          .
        </p>
      ) : null}
      {valtozat !== "eloAllat" ? (
        <p data-testid="szallitas-oldal-link">
          {t("product.shipping.moreLead")}
          <LocalizedClientLink
            href="/szallitas"
            className="underline underline-offset-2"
          >
            {t("product.shipping.moreLink")}
          </LocalizedClientLink>
          {t("product.shipping.moreTail")}
        </p>
      ) : null}
    </div>
  )
}

/**
 * AZ ELOALLAT-SZALLITAS SZAKASZ (cd65dc59): minden elo allat termeklapjan azonos szoveg, a "Szallitas es garancia" blokk "Elo allat" sora hivatkozik ra (`#eloallat-szallitas`). A masodik bekezdes (garancia, felelosseg)
 * JAVASLAT volt, Balazs "mehet ahogy Luca irta" valaszaval jovahagyott. A JOGI MONDAT a 198 UNAS termekoldalon allo szoveg SZO SZERINT (magazo marad, amig Luca a tegezo alakra nem valaszol, acrobot 74289).
 */
export function EloAllatSzallitasSzakasz() {
  const t = translator(useLocale())
  return (
    <section
      id="eloallat-szallitas"
      className="flex scroll-mt-24 flex-col gap-3 text-[14px]"
      style={{
        marginTop: "24px",
        paddingTop: "16px",
        borderTop: "1px solid var(--terv-keret)",
        lineHeight: "1.6",
      }}
      data-testid="eloallat-szallitas"
    >
      <h2 className="text-[16px] font-semibold">
        {t("product.shipping.liveSectionTitle")}
      </h2>
      <p>{t("product.shipping.liveSection1")}</p>
      <p>{t("product.shipping.liveSection2")}</p>
      <p data-testid="eloallat-jogi-mondat">
        {t("product.shipping.liveLegal")}
      </p>
    </section>
  )
}
