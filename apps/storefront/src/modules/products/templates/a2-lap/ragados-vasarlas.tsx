"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

import { useTranslate } from "@lib/i18n/use-translate"
import { convertToLocale } from "@lib/util/money"
import { A2Button } from "@modules/common/components/a2-button"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { BTN_PRIMARY, LINK } from "@modules/common/megjelenes"
import { orderUnitOf } from "@modules/products/components/product-actions/minimum-order-quantity"
import { variantPriced } from "@modules/products/components/stock-state/availability"
import { useVasarlas } from "@modules/products/components/vasarlas/kontextus"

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
  const a = useVasarlas()
  const [kesz, setKesz] = useState(false)
  const [hozzaadva, setHozzaadva] = useState(false)
  const idozito = useRef<number | null>(null)
  useEffect(
    () => () => {
      if (idozito.current !== null) window.clearTimeout(idozito.current)
    },
    [],
  )

  const egyseg = (
    a?.selectedVariant as
      | {
          calculated_price?: {
            calculated_amount?: number
            currency_code?: string
          }
        }
      | undefined
  )?.calculated_price
  const osszeg =
    a &&
    a.quantity > 1 &&
    typeof egyseg?.calculated_amount === "number" &&
    egyseg.currency_code
      ? convertToLocale({
          amount: egyseg.calculated_amount * a.quantity,
          currency_code: egyseg.currency_code,
        })
      : null
  const valasztani = !!a && (!a.selectedVariant || !a.isValidVariant)
  // a kivalasztott, ar nelkuli valtozatot a bolt nem engedi kosarba (tobbvaltozatu termeken a masiknak lehet ara)
  const arNelkul = !!a && !valasztani && !variantPriced(a.selectedVariant)
  const mertek = a ? orderUnitOf(a.product) : null
  const hiba = a?.kosarVisszajelzes?.hiba ? a.kosarVisszajelzes : null

  const kattintas = async () => {
    if (!a) return
    if (valasztani) {
      const valaszto = document.getElementById("vaz-mennyiseg")
      valaszto?.scrollIntoView({ behavior: "smooth", block: "center" })
      // a fokusz is odamegy (billentyuvel / felolvasoval a vevo nem marad a savon), ugyanugy, mint az ASZF-ugrasnal (barracuda 73205)
      valaszto
        ?.querySelector<HTMLElement>(
          "button:not([disabled]), select, input, [href], [tabindex]:not([tabindex='-1'])",
        )
        ?.focus({ preventScroll: true })
      return
    }
    const ok = await a.handleAddToCart()
    if (ok === true) {
      setKesz(true)
      setHozzaadva(true)
      if (idozito.current !== null) window.clearTimeout(idozito.current)
      idozito.current = window.setTimeout(() => setKesz(false), 1400)
    }
  }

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
          {hozzaadva ? (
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
          {osszeg && a ? (
            <span className="font-num" data-testid="ragados-sav-osszeg">
              {mertek
                ? `${a.quantity} ${mertek}`
                : t("product.pieces", { count: a.quantity })}{" "}
              · {osszeg}
            </span>
          ) : (
            egysegAr
          )}
        </div>
        {hiba ? (
          <p
            role="alert"
            className="font-text text-small text-[#b42318]"
            data-testid="ragados-sav-hiba"
          >
            {hiba.szoveg}
          </p>
        ) : null}
        {/* a felolvasonak: a gomb szovegvaltasat nem mindig mondjak ki, ezert kulon, lathatatlan allapotsor */}
        <span
          role="status"
          className="sr-only"
          data-testid="ragados-sav-allapot"
        >
          {kesz ? t("ujKezdolap.addedNamed", { name: nev }) : ""}
        </span>
      </div>
      <div
        className="termeklap-ragados-cselekves"
        data-testid="ragados-sav-cselekves"
      >
        {a ? (
          <A2Button
            type="button"
            className={`w-full ${kesz ? "!bg-tk-ok" : ""}`}
            isLoading={a.isAdding}
            disabled={arNelkul || (a.disabled && !valasztani)}
            onClick={() => void kattintas()}
            data-testid="ragados-sav-ugras"
          >
            {kesz
              ? t("ujKezdolap.inCart")
              : valasztani
                ? t("product.chooseVariant")
                : arNelkul
                  ? t("stock.notOrderable")
                  : t("cart.add")}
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
