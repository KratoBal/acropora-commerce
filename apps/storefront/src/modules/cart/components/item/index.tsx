"use client"

import { rendelesSorCsokkentes } from "@lib/util/get-product-price"
import { useTranslateFor } from "@lib/i18n/use-translate"
import { updateLineItem } from "@lib/data/cart"
import { localeOf } from "@lib/i18n/locale"
import { convertToLocale } from "@lib/util/money"
import { KOSAR_MOST_NEM_SIKERULT } from "@lib/util/kosar-uzenet"
import { HttpTypes } from "@medusajs/types"
import CartItemSelect from "@modules/cart/components/cart-item-select"
import ErrorMessage from "@modules/checkout/components/error-message"
import { useA2 } from "@modules/common/a2-context"
import DeleteButton from "@modules/common/components/delete-button"
import Lepteto from "@modules/common/components/lepteto"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { LINK } from "@modules/common/megjelenes"
import Spinner from "@modules/common/icons/spinner"
import Thumbnail from "@modules/products/components/thumbnail"
import { similarItemsHref } from "@modules/products/components/stock-state/availability"
import { useParams } from "next/navigation"
import { useState } from "react"

import CartLineState, { NotIncrementable } from "../line-state"
import { cartLineProduct, cartLineStateOf } from "../line-state/line-state"
import {
  maximumOrderQuantity,
  minimumOrderQuantity,
  orderQuantityStep,
} from "@modules/products/components/product-actions/minimum-order-quantity"
import { kosarMennyisegOpciok } from "./mennyiseg-opciok"
import { valtozatNev } from "./valtozat"
import { kosarValtozott } from "@modules/layout/components/kosar-allapot/kosar-esemeny"

type ItemProps = {
  item: HttpTypes.StoreCartLineItem
  type?: "full" | "preview"
  currencyCode: string
}

const Item = ({ item, type = "full", currencyCode }: ItemProps) => {
  const { countryCode } = useParams() as { countryCode: string }
  const t = useTranslateFor(localeOf(countryCode))
  const a2 = useA2()
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  /*
    A HIBA A MUVELET VALASZABOL JON, NEM A KIVETELBOL.

    Itt korabban `.catch((err) => setError(err.message))` allt. Fejlesztoi gepen
    ez mukodik; produkcioban NEM: a Next a szerver-muveletbol DOBOTT hiba
    uzenetet lecsereli egy altalanos angol mondatra es egy digestre, tehat a
    vevo azt latta volna a kosarban, amit a kedvezmenykodnal mar lemertunk
    (#371). Egy VISSZAADOTT ertek valtozatlanul atmegy a hataron.

    A `try/catch` ATTOL MEG ITT MARAD: az `updateLineItem` a ket hianyzo
    azonositora tovabbra is DOB (az a mi hibank, nem a vevoe), es kell egy ag,
    ami ilyenkor sem hagyja a lapot pörgo allapotban.
  */
  const changeQuantity = async (quantity: number) => {
    setError(null)
    setUpdating(true)

    try {
      const eredmeny = await updateLineItem({
        lineId: item.id,
        quantity,
      })

      if (!eredmeny.ok) {
        setError(eredmeny.uzenet)
      }
    } catch {
      setError(KOSAR_MOST_NEM_SIKERULT)
    } finally {
      kosarValtozott()
      setUpdating(false)
    }
  }

  /*
    A KESZLET FELSO HATARA MA NEM ISMERT, ES EZT KI KELL MONDANI.

    Itt korabban ket sor allt (`maxQtyFromInventory = 10` es egy `maxQuantity`,
    ami a `manage_inventory` agtol fuggetlenul SZINTEN 10-et adott), plusz a
    starter TODO-ja, hogy a valodi keszletet kellene ide hozni. A ket ag azonos
    erteke miatt a valtozo nem hordozott informaciot: egy helykitolto volt, ami
    KESZLET-KORLATNAK latszott.

    Ezert nem adunk at semmit: a `kosarMennyisegOpciok` harmadik argumentuma
    FELSO HATAR, es hianyaban vegtelen -- egy nem ismert korlat ne szukitsen.

    TODO: amikor a valodi keszlet elerheto lesz, AZT kell harmadik
    argumentumkent atadni (a darabszamot a fuggveny maga korlatozza tizre).
  */

  /**
   * AZ EGYEDI PÉLDÁNY A KOSÁRBAN.
   *
   * A jelző KIFEJEZETT, és ugyanabból a függvényből jön, mint a terméklapon
   * (`uniquePieceOf`) -- egy szabály, két hely. Amíg a vetítés nem hozza át,
   * minden sor NORMAL, és a kosár pontosan úgy néz ki, mint ma.
   *
   * === AZ ELKELT: MEG NEM ELERT ALLAPOT, ES MEGNEVEZEM A FELOLDASAT ===
   *
   * Ma semmi nem allitja elo, es ez nem elmaradas, hanem MERES (2026-09-08):
   *
   *   a kosar-lekerdezes NEM hozza a keszlet-mennyiseget, meg akkor sem, ha
   *   kifejezetten kerem (`items.variant.inventory_quantity` nincs a valaszban)
   *
   *   es ami dontobb: egy nulla keszletu EGYEDI peldanyt a bolt BE SEM ENGED a
   *   kosarba -- probaltam, HTTP 400, `insufficient_inventory`. Ugyanazon a
   *   nulla keszleten egy normal termek bekerul, mert nala a hatralek
   *   engedelyezett.
   *
   * Vagyis az ELKELT allapot CSAK ugy allhatna elo, ha a peldany MIKOZBEN a
   * kosarban van, fogy el. Ahhoz valodi keszlet kell egy egyedi peldany mogott,
   * es ma a bolt egyetlen valodi termeke sem visel keszletet.
   *
   * === A FELOLDASI FELTETEL, ES HONNAN KELL JONNIE A JELNEK ===
   *
   * Amikor valodi keszlet all egy egyedi peldany mogott, ez az allapot eletre
   * kel. De a jelnek NEM MINDEGY, honnan jon, es ezt acrobot erve dontotte el
   * (14553):
   *
   *   a bolt sajat rendelesei    SZERKEZETILEG VAKOK ra. A WYSIWYG peldanyok
   *                              tulnyomo reszet A BOLTBAN adjak el, nem a
   *                              webshopon, es arrol a Medusa semmit nem tud.
   *
   *   az Acropora OS             ott kel el a peldany (bolti eladas VAGY
   *                              webshopos rendeles), es az OS a torzsadat
   *                              gazdaja. A jelnek onnan kell jonnie, a
   *                              vetitesen at.
   *
   * Vagyis egy elohivo, ami a bolt rendeleseibol dolgozna, a valodi esetek
   * TOBBSEGET nem latna -- es epp attol latszana mukodonek, hogy a ritkabb
   * esetet helyesen kezeli.
   *
   * A MAI ALLAPOT, MERVE (2026-09-08, a bolt teljes katalogusa): 1492
   * valtozatbol EGYETLEN visel nulla folotti keszletet, es az a sajat
   * proba-termekunk (TEST0001, 4242 darab). Vagyis egyetlen valodi termek sem.
   *
   * ADDIG A `stillAvailable` IGAZ, es ez tudatos: egy elohivo, ami nem tud
   * elsulni, diszlet. (acrobot egyetertett, 14559 -- es hozzatette, hogy ebben
   * a dobozban ez mar a MASODIK diszlet lett volna, ami azt jelzi, hogy a doboz
   * a valosag elott jar.)
   */
  /**
   * A TERMEK-OBJEKTUM A SORHOZ. Merve: a valtozat alatti termek CSAK az
   * azonositot hordozza, a mezoket az `item.product` hozza. A valasztas a
   * `cartLineProduct` fuggvenyben all, allitassal.
   */
  const sorTermeke = cartLineProduct(item)

  const lineState = cartLineStateOf({
    productMetadata: sorTermeke.metadata,
    stillAvailable: true,
  })

  /**
   * AZ ÁRAK: a sor összege és az egységár, a kedvezményes ár áthúzott
   * eredetivel. A számolás a közös `LineItemPrice` és `LineItemUnitPrice`
   * komponensekével azonos, a kosár saját, szótáras és világos kirajzolásával
   * (azok a pénztár és a rendelés oldalán is állnak, és azok külön kör).
   */
  const sorOsszeg = item.total ?? 0
  /*
    ATHUZAS CSAK VALODI ARCSOKKENTESNEL (Omnibus 2/A., acrobot 2026-11-19): a sor eredeti osszege (`original_total`) a listaar, nem
    egy korabbi eladasi ar, es egy kuponos kedvezmeny sem arcsokkentes. A kosar akkor huz at, ha a SOR SAJAT metaadata
    (`*items.metadata`) ismeri a 30 napos legalacsonyabb arat ES az nagyobb a fizetendo aranal (`rendelesSorCsokkentes`, a rendeles sorainak
    fuggvenye, ugyanaz a dontes). A backend a masolatot CSAK AKKOR keszti, ha a valtozat mostani ara akcios arlistabol jon, mint a termeklap
    feltetele (barracuda 77278): egy akcio utan maradt kulcs nem huz at. Adat nelkul csak a fizetendo ar latszik.
  */
  const csokkentes = rendelesSorCsokkentes(item, currencyCode)
  const kedvezmenyes = csokkentes !== null
  const sorEredeti = csokkentes?.line_reference_number ?? 0
  const egysegAr = sorOsszeg / (item.quantity || 1)
  const egysegEredeti = csokkentes?.unit_reference_number ?? 0
  const penz = (amount: number) =>
    convertToLocale({ amount, currency_code: currencyCode })

  return (
    <tr
      className="grid w-full grid-cols-[72px_minmax(0,1fr)_auto] gap-x-4 gap-y-2 border-t border-tk-line py-5 align-top first:border-t-0 small:table-row small:py-0"
      data-testid="product-row"
    >
      <td
        className={
          type === "preview"
            ? "row-span-2 w-16 small:py-5 small:pr-4"
            : `${a2 ? "" : "row-span-2 "}small:w-28 small:py-5 small:pr-5`
        }
      >
        {/*
          A KEP LINKJE NEVET KAP A TERMEK NEVEBOL (task t-20261116-penztar-link-nev). A kep `alt`-ja a termek neve, DE egy kep nelkuli
          terméknél a Thumbnail diszito (`alt=""`) helykitoltot rajzol, es akkor a link neve ures lenne: a CI akadalymentessegi
          merese a penztar cim- es szallitas-lapjan ezt latta ("bill:nev", `a#flex.w-full`, 2026-11-16 CI-naplo).
          A fokusz befele rajzolt (`outline-offset: -3px`): a kep dobozanak `overflow: hidden` levagna a kulso kontúrt (barracuda 71991, 4. pont).
        */}
        <LocalizedClientLink
          href={`/termek/${item.product_handle}`}
          className="flex w-full overflow-hidden rounded-[var(--r-btn)] border border-tk-line focus-visible:outline-offset-[-3px]"
          aria-label={item.product_title || item.title || undefined}
          // a cim-link a nev: a kep linkje ugyanoda vezet, ezert nem kulon fokuszpont es nem kulon felolvasott link (Picasso/barracuda 17. pont)
          tabIndex={type === "full" ? -1 : undefined}
          aria-hidden={type === "full" ? true : undefined}
        >
          <Thumbnail
            alt={item.product_title ?? item.title ?? ""}
            thumbnail={item.thumbnail}
            images={item.variant?.product?.images}
            size="square"
          />
        </LocalizedClientLink>
      </td>
      <td
        className={`col-start-2 text-left small:py-5 small:pr-4${a2 && type === "full" ? " col-span-2 small:col-span-1" : ""}`}
      >
        <p
          className={`text-h3 text-tk-ink${a2 && type === "full" ? " line-clamp-3" : ""}`}
          data-testid="product-title"
        >
          {type === "full" ? (
            <LocalizedClientLink
              href={`/termek/${item.product_handle}`}
              className={LINK}
              data-testid="product-title-link"
            >
              {item.product_title}
            </LocalizedClientLink>
          ) : (
            item.product_title
          )}
        </p>
        {valtozatNev(item.variant?.title, item.product_title) ? (
          <p
            className="mt-0.5 text-small text-tk-muted"
            data-testid="product-variant"
          >
            {valtozatNev(item.variant?.title, item.product_title)}
          </p>
        ) : null}
        <CartLineState
          state={lineState}
          similarHref={similarItemsHref(sorTermeke)}
          countryCode={countryCode}
        />
      </td>
      {type === "full" && (
        <td
          className={`small:py-5 small:pr-4 ${a2 ? "col-span-2 col-start-1 small:col-start-2" : "col-span-2 col-start-2"}`}
        >
          <div className="flex items-center gap-3">
            {lineState !== "NORMAL" ? (
              <NotIncrementable countryCode={countryCode} />
            ) : a2 ? (
              /*
                A v2 (Picasso kosar.html): LEPTETO a legordulo helyett. A kovetkezo / elozo ertek UGYANABBOL a listabol jon, mint a legordulo opcioi (a termek minimuma, lepeskozze, rendelesi maximuma), tehat a kosar semmit nem enged,
                amit a legordulo nem engedett; a vegen a gomb tiltott.
              */
              (() => {
                const lista = kosarMennyisegOpciok({
                  minimum: minimumOrderQuantity(sorTermeke),
                  jelenlegi: item.quantity,
                  lepes: orderQuantityStep(sorTermeke),
                  rendelesiMaximum: maximumOrderQuantity(sorTermeke),
                })
                const elozo = [...lista]
                  .reverse()
                  .find((m) => m < item.quantity)
                const kovetkezo = lista.find((m) => m > item.quantity)
                return (
                  <Lepteto
                    ertek={item.quantity}
                    csokkenthet={elozo !== undefined}
                    novelheto={kovetkezo !== undefined}
                    onCsokkent={() =>
                      elozo !== undefined && changeQuantity(elozo)
                    }
                    onNovel={() =>
                      kovetkezo !== undefined && changeQuantity(kovetkezo)
                    }
                    csokkentCimke={t("product.qtyDecrease")}
                    novelCimke={t("product.qtyIncrease")}
                    mertekCimke={t("cartPage.quantityLabel")}
                    tiltott={updating}
                    data-testid="product-lepteto"
                  />
                )
              })()
            ) : (
              <CartItemSelect
                aria-label={t("cartPage.quantityLabel")}
                value={item.quantity}
                onChange={(value) =>
                  changeQuantity(parseInt(value.target.value))
                }
                data-testid="product-select-button"
              >
                {/*
                A LISTA A MINIMUMTOL INDUL, A LEPESKOZT ES A RENDELESI
                MAXIMUMOT IS OLVASSA: ugyanabbol a modulbol, mint a
                termeklap, kulonben a kosar mas mennyisegeket kinalna, mint
                amit a lap enged.
              */}
                {kosarMennyisegOpciok({
                  minimum: minimumOrderQuantity(sorTermeke),
                  jelenlegi: item.quantity,
                  lepes: orderQuantityStep(sorTermeke),
                  rendelesiMaximum: maximumOrderQuantity(sorTermeke),
                }).map((mennyiseg) => (
                  <option value={mennyiseg} key={mennyiseg}>
                    {mennyiseg}
                  </option>
                ))}
              </CartItemSelect>
            )}
            <DeleteButton
              id={item.id}
              ariaLabel={t("cartPage.deleteLine")}
              data-testid="product-delete-button"
              szoveges
            >
              {t("cartPage.deleteLineShort")}
            </DeleteButton>
            {updating && <Spinner />}
          </div>
          <ErrorMessage error={error} data-testid="product-error-message" />
        </td>
      )}
      {type === "full" && (
        <td className="hidden small:table-cell small:py-5 small:pr-4">
          <div className="font-num text-small text-tk-muted">
            {kedvezmenyes && (
              <p>
                <span data-testid="product-unit-reference-label">
                  {t("product.originalPrice")}{" "}
                </span>
                <span
                  className="line-through"
                  data-testid="product-unit-original-price"
                >
                  {penz(egysegEredeti)}
                </span>
              </p>
            )}
            <span data-testid="product-unit-price">{penz(egysegAr)}</span>
          </div>
        </td>
      )}
      <td
        className={`col-start-3 text-right small:py-5 ${a2 && type === "full" ? "row-start-2 self-center small:row-start-1" : "row-start-1"}`}
      >
        <div className="flex flex-col items-end">
          {type === "preview" && (
            <span className="font-num text-small text-tk-muted">
              {item.quantity}x {penz(egysegAr)}
            </span>
          )}
          {kedvezmenyes && (
            <span className="font-num text-small text-tk-muted">
              {/*
                A FELIRAT A SORON: az athuzott osszeg a 30 napos LEGALACSONYABB ar, nem a regi listaar (a termeklapon is ez a felirat all az athuzott ar
                elott). Asztali nezetben az egysegar oszlopa viseli (a sorosszeg mellett ugyanaz a felirat felesleges), telefonon es az osszegzo
                elonezetben (nincs egysegar oszlop) a sorosszeg.
              */}
              <span
                className={type === "full" ? "small:hidden" : undefined}
                data-testid="product-reference-label"
              >
                {t("product.originalPrice")}{" "}
              </span>
              <span
                className="line-through"
                data-testid="product-original-price"
              >
                {penz(sorEredeti)}
              </span>
            </span>
          )}
          <span
            className="font-num text-price-card"
            data-testid="product-price"
          >
            {penz(sorOsszeg)}
          </span>
          {/* telefonon nincs egysegar oszlop: a darabar a sorosszeg alatt latszik (Picasso 72000, 2. megjegyzes), asztalon az oszlope */}
          {type === "full" && (!a2 || item.quantity > 1) ? (
            <span
              className="font-num text-small text-tk-muted small:hidden"
              data-testid="product-unit-price-mobile"
            >
              {t("cartPage.unitPriceEach", { price: penz(egysegAr) })}
            </span>
          ) : null}
        </div>
      </td>
    </tr>
  )
}

export default Item
