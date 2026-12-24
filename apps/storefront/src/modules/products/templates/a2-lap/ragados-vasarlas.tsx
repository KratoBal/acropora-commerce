"use client"

import type { ReactNode } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import { A2Button } from "@modules/common/components/a2-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_PRIMARY, LINK } from "@modules/common/megjelenes"
import { useSavKosar } from "@modules/products/components/vasarlas/sav-kosar"

/**
 * A TELEFONOS RAGADOS SAV VASARLASA AZ A v2-BEN (Picasso 73193, 73200). A sav eddig egy HORGONY volt (`#vaz-mennyiseg`): a "Kosarba" felirat a lap mennyiseg-dobozahoz gorgetett, es SEMMIT nem tett a kosarba,
 * a vevo viszont azt hitte, hogy a savban lathato arat veszi meg. Most igazmondo: a sav a lap vasarlasi allapotat (`useVasarlas`: a kivalasztott valtozat, a beallitott MENNYISEG, a hozzaadas) olvassa, tehat
 *  - a termek neve egy sorban (levagva); az ar a mennyisegre szamolt ("3 db · 31 500 Ft"; egynel a lap sajat egysegara, `ProductPrice`: egy forras, nem sajat szamitas),
 *  - a "Kosarba" gomb UGYANAZT a hozzaadast hivja, mint a fo gomb (ugyanaz a rendelesi maximum-szabaly es visszajelzes),
 *  - ha meg nincs kivalasztott valtozat, a gomb "Válassz változatot", es a valasztohoz gorget (nem tesz semmit a kosarba),
 *  - A VISSZAJELZES A SAVBAN VAN (a fejlec nem ragados, a szamlalo gorgetve nem latszik): siker utan a gomb 1,4 mp-ig zold "Kosárban" (csokkentett mozgasnal is), a nev helyen "Kosár megnyitása" link marad,
 *    egy lathatatlan role=status sor mondja a felolvasonak ("Kosárba téve: <nev>"); hibanal (maximum elerve, nem sikerult) egy soros piros szoveg (role=alert), nem eltuno toast. A sav a hozzaadas UTAN is marad.
 * Provider nelkul (a vaz specjei) a regi viselkedes: a horgony.
 */
export default function SavVasarlas({
  nev,
  egysegAr,
}: {
  nev: string
  /** A lap sajat egysegara (`ProductPrice`): egy darabnal ez latszik, nem sajat szamitas. */
  egysegAr: ReactNode
}) {
  const t = useTranslate()
  const sav = useSavKosar()

  return (
    <div
      data-testid="ragados-sav"
      className="flex items-center gap-[10px] border-t px-[18px] py-[14px] lg:hidden"
      // a hatteret az A2RagadosSav burok adja (`--surface`): ez a felulet NEM visel sajat lap-foldet (a `vilag-kovetes` orzo erre figyel)
      style={{ borderColor: "var(--terv-keret)" }}
    >
      <div className="flex-1">
        <div
          className="text-xs"
          style={{ color: "var(--terv-szoveg-halvany)" }}
          data-testid="ragados-sav-cimke"
        >
          {sav?.hozzaadva ? (
            <LocalizedClientLink
              href="/cart"
              // a koppintasi terulet 44 px magas (a lathato szoveg kicsi marad): a `before` a sor magassagat nem valtoztatja, csak a talalati teruletet nagyitja. A `truncate` (overflow hidden) a BELSO feliraton all,
              // mert ugyanazon az elemen levagna a sajat `before`-jat is (barracuda 73212)
              className={`${LINK} relative block before:absolute before:inset-x-0 before:-inset-y-[14px] before:content-['']`}
              data-testid="ragados-sav-kosar-link"
            >
              <span className="block truncate">
                {t("product.stickyOpenCart")}
              </span>
            </LocalizedClientLink>
          ) : (
            <span className="block truncate">{nev}</span>
          )}
        </div>
        <div
          className="termeklap-ragados-ar text-base font-semibold lg:text-xl lg:font-bold"
          data-testid="ragados-sav-ar"
        >
          {sav?.tobbDarab ? (
            <span className="font-num" data-testid="ragados-sav-osszeg">
              {sav.tobbDarab.darab} · {sav.tobbDarab.osszeg}
            </span>
          ) : (
            egysegAr
          )}
        </div>
        {sav?.hiba ? (
          <p
            role="alert"
            className="font-text text-small text-[#b42318]"
            data-testid="ragados-sav-hiba"
          >
            {sav.hiba}
          </p>
        ) : null}
        {/* a felolvasonak: a gomb szovegvaltasat nem mindig mondjak ki, ezert kulon, lathatatlan allapotsor */}
        <span
          role="status"
          className="sr-only"
          data-testid="ragados-sav-allapot"
        >
          {sav?.kesz ? t("ujKezdolap.addedNamed", { name: nev }) : ""}
        </span>
      </div>
      <div
        className="termeklap-ragados-cselekves"
        data-testid="ragados-sav-cselekves"
      >
        {sav ? (
          <A2Button
            type="button"
            className={`w-full ${sav.kesz ? "!bg-tk-ok" : ""}`}
            isLoading={sav.toltes}
            disabled={sav.tiltva}
            onClick={() => void sav.kattintas()}
            data-testid="ragados-sav-ugras"
          >
            {sav.felirat}
          </A2Button>
        ) : (
          <a
            href="#vaz-mennyiseg"
            data-testid="ragados-sav-ugras"
            className={`${BTN_PRIMARY} w-full`}
          >
            {t("cart.add")}
          </a>
        )}
      </div>
    </div>
  )
}
