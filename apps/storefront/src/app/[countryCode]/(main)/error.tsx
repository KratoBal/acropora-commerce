"use client"

import { useEffect } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import { elavultLap } from "@lib/util/elavult-lap"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { LINK } from "@modules/common/megjelenes"

/**
 * A NYILVANOS LAPOK HIBA-HATARA.
 *
 * MIERT LETEZIK: e nelkul a Next.js SAJAT, ANGOL hibalapja jelenik meg a
 * vevonek. Egy elesitesi nap barmilyen atmeneti hibaja (a bolt nem valaszol,
 * egy lekerdezes idotullepese) igy nem magyar mondat, hanem keretrendszer-lap.
 *
 * A SZOVEG NEM UJ: a "Hiba tortent" a mar meglevo 404-lapok metaadatabol jon,
 * a "Vissza a fooldalra" pedig szo szerint azokrol a lapokrol. Uzleti igeretet
 * (szallitas, garancia, elerhetoseg) SZANDEKOSAN nem tartalmaz -- az kulon
 * dontes, es nem a hibalapon dol el.
 *
 * A SZOVEG A SZOTARBOL JON (`errorPage.*`, hu es en): az angol boltban angolul
 * all. Forditas, NEM szerkesztheto vevoi szoveg: a kulcsok nincsenek a katalogus
 * csoportjai kozott. A `global-error.tsx` ezt NEM hasznalja (a gyoker elrendezes
 * helyett rajzol, ott nincs nyelvi kornyezet: nautilus indoka a #927 leirasaban).
 *
 * A LINKEK SZINE A BOLT SAJAT LINK-OSZTALYA (`LINK`: tintaszin, alahuzas), NEM a Medusa UI alap kek (`text-ui-fg-interactive`): az a feher hatteren 3,56:1 volt
 * (14 px szoveg, 4,5 kell), mert a K19 atvizsgalas a markaoldalak hibalapjan merte (2026-12-16). Ugyanezert nem `InteractiveLink`: az a kek szint viseli.
 *
 * A FUGGVENY NEVE SZANDEKOSAN NEM `Error`: az arnyekolna a beepitett `Error`
 * konstruktort ott, ahol valaki `Error` neven importalja -- es akkor egy
 * `new Error(...)` a KOMPONENST hivna meg. Merve: a sajat specem elso valtozata
 * pontosan igy hasalt el (`TypeError: Cannot read properties of null (reading
 * 'useEffect')`), es a hiba-verem "new Error" alakban mutatta, ami ELVEZET a
 * valodi oktol. A Next.js a DEFAULT exportot hasznalja, a nev szabad.
 *
 * A `reset` a Next.js sajat ujraprobalasa: ugyanazt a szegmenst rendereli ujra,
 * teljes lap-ujratoltes nelkul. Ezert all elol -- egy atmeneti hibanal ez az
 * olcso kiut, es csak utana a visszavezeto ut.
 */
export default function HibaHatar({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslate()
  useEffect(() => {
    // A NAPLOBA MEGY, A LAPRA NEM. A `digest` az egyetlen azonosito, ami a
    // szerver-oldali hibat osszekoti ezzel a lappal; a hibauzenet MAGA nem
    // kerul a vevo ele, mert belso reszleteket hordozhat.
    console.error("Storefront hiba:", error.digest ?? error.message)
  }, [error])

  // a lap egy korabbi kirakat-valtozatrol jott (V2, `elavultLap`): a `reset` nem segit, csak a teljes ujratoltes
  const elavult = elavultLap(error)
  return (
    <div className="flex flex-col gap-4 items-center justify-center min-h-[calc(100vh-64px)]">
      <h1 className="text-2xl-semi text-ui-fg-base">
        {t(elavult ? "errorPage.staleTitle" : "errorPage.title")}
      </h1>
      <p className="text-small-regular text-ui-fg-base">
        {t(elavult ? "errorPage.staleText" : "errorPage.text")}
      </p>
      <button
        type="button"
        onClick={elavult ? () => window.location.reload() : reset}
        className={`${LINK} text-small-regular`}
        data-testid="hiba-ujraprobalas"
      >
        {t(elavult ? "errorPage.reload" : "errorPage.retry")}
      </button>
      <LocalizedClientLink href="/" className={`${LINK} text-small-regular`}>
        {t("errorPage.home")}
      </LocalizedClientLink>
      <LocalizedClientLink
        href="/store"
        className={`${LINK} text-small-regular`}
      >
        {t("errorPage.products")}
      </LocalizedClientLink>
    </div>
  )
}
