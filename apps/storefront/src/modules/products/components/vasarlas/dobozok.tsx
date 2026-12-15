"use client"

import { useLocale } from "@lib/i18n/use-translate"
import { translator } from "@lib/i18n/dictionary"
import { A2Button as Button } from "@modules/common/components/a2-button"
import { useA2 } from "@modules/common/a2-context"
import OptionSelect from "@modules/products/components/product-actions/option-select"
import { vanValaszthatoOpcio } from "@modules/products/components/product-actions/valaszthato-opciok"

import { getProductPrice } from "@lib/util/get-product-price"
import { convertToLocale } from "@lib/util/money"
import { omnibusReferenceOf, type OmnibusReference } from "@lib/util/omnibus"
import { percMulva } from "@lib/util/kosar-foglalas"

import ProductPrice from "../product-price"
import StockState from "../stock-state"
import { useVasarlas } from "./kontextus"

/**
 * A NEGY VASARLASI DOBOZ, KULON-KULON -- A TERV SZERINT.
 *
 * A terv a jobb oszlopot negy dobozra bontja, es eddig mind a negy tartalma
 * EGY dobozban allt (a `mennyiseg` slotban), mert egyetlen komponens volt.
 * Az allapot most az `allapot.tsx`-ben lakik, tehat a negy doboz kulon
 * olvashatja ugyanazt -- a viselkedes valtozatlan.
 *
 * MINDEGYIK `null`-t ad provider nelkul, es ez SZANDEKOS: a vaz ilyenkor a
 * varakozo szoveget mutatja, ami a helyes valasz. A varrat merese nem itt van,
 * hanem a megepitett lapon.
 */

/** 6. doboz: AR. */
export function ArDoboz() {
  const locale = useLocale()
  const a = useVasarlas()
  if (!a) return null
  /*
    AZ OMNIBUS-SOR A VALASZTOTT VALTOZATE (nem az elso valtozate), es CSAK akkor all, ha a
    fizetendo ar a hivatkozasi ar ALATT van (`omnibusReferenceOf`). Az ar nelkuli allapotban
    (a szamolt ar meg nem jott) nincs mihez viszonyitani, tehat nincs sor.
  */
  const shown = a.selectedVariant
    ? getProductPrice({ product: a.product, variantId: a.selectedVariant.id })
        .variantPrice
    : null
  const referencia = omnibusReferenceOf(
    a.selectedVariant?.metadata,
    shown
      ? {
          amount: shown.calculated_price_number,
          currencyCode: shown.currency_code,
        }
      : null,
  )
  return (
    <>
      <ProductPrice
        product={a.product}
        variant={a.selectedVariant}
        locale={locale}
      />
      <OmnibusSor referencia={referencia} />
    </>
  )
}

/**
 * AZ OMNIBUS-SOR: "Az árcsökkentés előtti 30 nap legalacsonyabb ára: X" (V0.2, 3. szelet).
 *
 * TISZTA MEGJELENITES: a hivo (`ArDoboz`) donti el, hogy van-e mit mondani
 * (`omnibusReferenceOf`), ez csak kirajzol. `null`: nincs sor, semmi nem all a helyen.
 *
 * KET SZOVEG VAN, ES A KETTO NEM UGYANAZT ALLITJA. Teljes tortenetnel (`complete`) a 30 napos
 * mondat all. Ha a valtozat ar-tortenete FIATALABB 30 napnal, a "30 nap" szo nem lenne igaz: a
 * rovidebb szoveg az AR ISMERT IDOSZAKAROL szol ("... {since} ota"), NEM arrol, hogy a termek mioata
 * kaphato (az ar-tortenetunk fiatalabb a termekeknel; barracuda, #647). Az ismeretlen aru reset az OS
 * nem irja ki, es a `omnibusReferenceOf` az ellentmondo napokat eldobja: ide csak ertelmes alak jut.
 * A SZOVEGEK JOGI MEGFOGALMAZASA Balazs/jogasz tetele; ez a ket mondat a mostani, nem a vegleges.
 */
export function OmnibusSor({
  referencia,
}: {
  referencia: OmnibusReference | null
}) {
  const locale = useLocale()
  const t = translator(locale)
  if (!referencia) return null
  const price = convertToLocale({
    amount: referencia.amount,
    currency_code: referencia.currencyCode,
  })
  const since = new Date(
    `${referencia.historyBegins}T00:00:00Z`,
  ).toLocaleDateString(locale === "hu" ? "hu-HU" : "en-GB", {
    timeZone: "UTC",
    year: "numeric",
    month: locale === "hu" ? "numeric" : "short",
    day: "numeric",
  })
  return (
    <p
      className="text-[12.5px]"
      style={{
        marginTop: "4px",
        color: "var(--terv-szoveg-halvany)",
        fontFamily: "var(--terv-betu-fo-lanc)",
      }}
      data-testid="vaz-omnibus-sor"
    >
      {referencia.complete
        ? t("product.omnibusLine", { price })
        : t("product.omnibusLineShort", { price, since })}
    </p>
  )
}

/**
 * 7. doboz: ELERHETOSEG.
 *
 * A terv felirata "Keszlet, szallitas, bolti atvetel". Ebbol MA a keszlethez
 * kotodo ket teny letezik, es mind a ketto MAR MEGVOLT, csak rossz helyen:
 *
 *   a kiszereles (`Kiszereles: ...`)   eddig is itt allt, a `vazTartalom`-bol
 *   a minimalis rendelesi mennyiseg    eddig a GOMB ALATT, a 9. dobozban
 *
 * A szallitas es a bolti atvetel NEM letezik adatkent, tehat nem kerul ide
 * kitalalt sor.
 *
 * ES AMI SZANDEKOSAN NEM KERUL IDE: a keszlet-allapot SZOVEGE ("Kosarba",
 * "Nincs raktaron", "Eladva"). Azt a 9. doboz gombja MONDJA KI, ugyanabbol az
 * `availabilityLabel` terkepbol. Ha ide is kiirnank, ket allitas allna
 * ugyanarrol a lapon, es a ketto elcsuszasa NEM hibazna, csak mast mutatna --
 * ugyanaz az alak, amiert a ragados sav sem szamol sajat arat.
 */
export function ElerhetosegDoboz({
  rendelesiMondat,
  keszlet,
  eloAllatMondat,
  boltiAtvetel,
}: {
  /**
   * A BOLTI ATVETEL SORA, IGERET NELKUL (kartya 5b558e4c, acrobot 57460). A terv harmadik sora ("Bolti atvetel: Ma
   * 18:00-ig") azonnali atvetelt igerne, es azt a kirakat nem tudja (egy raktarhelyre vetitunk, nem tudjuk, a boltban van-e
   * a darab): az a dontes Balazse. Ami ma igaz: az atvetel ingyenes, nyitvatartasi idoben, a nyitvatartas a `ceg.ts`-bol. A
   * hivo dont (`anyVariantPurchasable`): ugyanaz a feltetel, amin a hatter a bolti atvetelt engedi (`variantHasStock`: nem
   * kezelt keszlet, utanrendeles vagy van darab), tehat ahol ez a sor all, ott a penztar is felkinalja. Az eloallat-szallitas
   * sora NEM kerul ide, amig Balazs nem dont rola.
   */
  boltiAtvetel?: boolean
  /**
   * AZ ELO ALLAT BOLTI ATVETELI MONDATA (task t-20261116-keszletdoboz-eloallat, acrobot 53793): a terv harmadik soranak ("Bolti atvetel")
   * a MAR DONTOTT tenye az elo allat lapjan (Balazs, 2026-09-29: elo allat csak bolti atvetellel), ugyanabbol a konstansbol,
   * amelyik a tartasi blokk aljan all (`ELO_ALLAT_FIGYELMEZTETES`): a szoveg nem allhat ket helyen. A hivo adja at, ez a doboz csak
   * kirajzolja (tiszta megjelenites), es ures/hianyzo ertekre nincs sor. NEM cimke-ertek par: a mondatnak nincs cimkeje, mint a
   * rendelesi mondatnak, es kitalalt cimke kitalalt szoveg lenne.
   */
  eloAllatMondat?: string | null
  rendelesiMondat?: string | null
  /**
   * A SZUKOSSEG SZAMA, VAGY `null`. A dontest a hivo hozza
   * (`scarcityCountOf`), es itt csak kirajzolas van -- ugyanaz a szabaly,
   * mint a rendelesi mondatnal: a szoveg NE ket helyen alljon.
   */
  keszlet?: number | null
}) {
  const t = translator(useLocale())
  /**
   * A MONDAT KESZEN ERKEZIK, ES EZ A VALTOZAS LENYEGE.
   *
   * Eddig a doboz a MINIMUM SZAMAT kapta, es maga fogalmazta meg a mondatot.
   * Harom parameter (minimum, lepeskoz, maximum) mellett ez azt jelentene,
   * hogy a szoveg KET helyen all: itt es a `product-actions/index.tsx`-ben --
   * es a ketto szet tudna csuszni ugy, hogy semmi nem hibazik, csak mast
   * mondanak ugyanarrol a termekrol.
   *
   * Ezert a szoveget az `orderQuantityHint` allitja elo, es a doboz csak
   * megjeleniti. A `null` tovabbra is azt jelenti, hogy nincs mit mondani.
   */
  const minimumSor = rendelesiMondat ? (
    /**
     * A RENDELESI MONDAT NEM CIMKE-ERTEK PAR, TEHAT NEM IS AZ LESZ.
     *
     * A tervbeli sorok mind ketreszuek (bal oldalt cimke, jobb oldalt ertek).
     * Ez egy MONDAT ("legalabb 2 darab rendelheto"), aminek nincs cimkeje. Ha
     * eroltetnenk ra egyet, kitalalt szoveg kerulne a lapra -- ezert teljes
     * szelessegben all a melyedesen belul.
     */
    <p
      className="text-[13.5px]"
      style={{ color: "var(--terv-szoveg-halvany)" }}
      data-testid="vaz-rendelesi-mondat"
    >
      {rendelesiMondat}
    </p>
  ) : null

  /**
   * TISZTA MEGJELENITES, KONTEXT NELKUL -- ES EZ SZANDEKOS.
   *
   * A masik harom doboz allapotot olvas; ez ketto TENYT, es mindketto a
   * termekbol szamolhato (`unas_unit`, `unas_minimum_order_quantity`). Ha
   * kontextbol venne oket, egy provider nelkuli lapon URESEN allna ugy, hogy a
   * vaz TELINEK jeloli -- rosszabb, mint a varakozas.
   */
  /*
    A SZUKOSSEG-SOR IS ADAT, tehat az ures-orzonek szamitania kell ra.
    Enelkul a doboz `null`-t adna egy olyan termeken, aminek CSAK keszlet-sora
    van -- es a hivo oldali dontes (`scarcityCountOf`) hiaba lenne helyes.
    Ezt a sajat doboz-szintu allitasom fogta meg, nem a fuggveny harom zoldje.
  */
  const eloAllatSor = eloAllatMondat ? (
    <p
      className="text-[13.5px]"
      style={{ color: "var(--terv-szoveg-halvany)" }}
      data-testid="vaz-eloallat-atvetel"
    >
      {eloAllatMondat}
    </p>
  ) : null
  const atvetelSor = boltiAtvetel ? (
    <div
      className="flex flex-col gap-[2px] text-[13.5px]"
      data-testid="vaz-bolti-atvetel"
    >
      <div className="flex items-baseline justify-between gap-4">
        <span style={{ color: "var(--terv-szoveg-halvany)" }}>
          {t("product.pickupLabel")}
        </span>
        <span>{t("product.pickupValue")}</span>
      </div>
      <span style={{ color: "var(--terv-szoveg-halvany)" }}>
        {t("product.pickupHours")}
      </span>
    </div>
  ) : null
  if (!minimumSor && !eloAllatSor && !atvetelSor && typeof keszlet !== "number")
    return null

  /**
   * A DOBOZ MELYEDES A PANELEN BELUL, ES EZ A TERVBOL MERT ALAK (2026-09-08).
   *
   * A terv sotet lapjan a keszlet-sor igy all:
   *
   *     margin-top:18px; padding:14px;
   *     background:oklch(0.17 0.016 250);
   *     display:flex; flex-direction:column; gap:6px
   *
   * es a benne allo sorok ketreszuek: `justify-content:space-between`,
   * 13,5 pixel, a cimke halvany, az ertek 600-as vastagsagu.
   *
   * A 0.17 a `--terv-hatter`, vagyis a LAP erteke -- a doboz tehat a panelbol
   * KIVAGOTT melyedes, nem egy rateett kartya. Uj token nem kellett hozza.
   * A `margin-top:18px` sem kerul ide: a kozos panel belso terkoze mar 18 pixel.
   *
   * === A KET VILAG ITT IS ELLENTETES IRANYBA MEGY, UGYANABBOL AZ OKBOL ===
   *
   * Sotetben a melyedes (0.17) SOTETEBB a panelnel (0.205). Vilagosban a
   * `--terv-hatter` 0.99, a panel 0.955, tehat VILAGOSABB lesz -- kiemelkedes,
   * nem melyedes. Nem javitjuk: a terv ket vilagos lapjan NINCS ilyen panel,
   * tehat nincs mihez igazodni, es egy kitalalt ertek tervbelinek latszana.
   *
   * === A CIMKE SZINE A MEGLEVO TOKEN, ES A KULONBSEG MERVE 0,02 ===
   *
   * A tervben a cimke `oklch(0.74 0.012 250)`, a tokenunk `oklch(0.72 ...)`.
   * A sotet tervlap HAT kulonbozo halvany szovegszint hasznal 0.68 es 0.74
   * kozott (13, 12, 9, 9, 7 es 6 elofordulassal). Hat ertek egy ilyen szuk
   * savban nem hat szerep, hanem a tervfajl zaja -- ezert a meglevo token megy
   * ide, nem egy uj a 0,02-ert.
   *
   * === ES AMI SZANDEKOSAN NEM KERUL IDE, VALTOZATLANUL ===
   *
   * A tervbeli harom sorbol ("Keszlet", "Eloallat-szallitas", "Bolti atvetel")
   * ma egyiknek sincs adata ilyen alakban. A szallitas es az atvetel nem
   * letezik adatkent, a keszlet SZOVEGET pedig a 9. doboz gombja mondja ki --
   * ha ide is kiirnank, ket allitas allna ugyanarrol. A melyedes tehat a
   * MEGLEVO ket tenyt kapja meg, uj sor nelkul.
   */
  /*
    A MELYEDES A LAP TOKENJET VISELI, ES A TERVBEN VAN EGY MASIK ERTEK IS --
    ez a mondat azert all itt, hogy ket het mulva ne kelljen ujra lemerni
    (acrobot merese, 2026-09-08).

    A 2a szakasz KET keretet tartalmaz, es a keszlet-sor MIND A KETTOBEN ott
    van, KULONBOZO hatterrel:

      a 1440 pixeles ASZTALI kereten belul   oklch(0.17 0.016 250)  <- ez all itt
      a  390 pixeles MOBIL   kereten belul   oklch(0.215 0.018 249)

    Nem ket VALTOZAT, hanem ugyanaz a lap ket MERETBEN: a mobil blokk sajat
    fejleccel indul, es ott az elhelyezes-seged GOMB, nem beagyazott doboz.

    Mi az asztali nezetet epitjuk, tehat a 0.17 -- es az a `--terv-hatter`,
    uj token nelkul. A 0.215 AKKOR kap tokent, amikor a mobil nezet epul, es
    AKKOR a szerepebol levezetve, nem ebbol az ertekbol visszafejtve.

    ES AMIERT A KET ERTEK GYANUT KELTETT: ellentetes iranyba emelnek ki. Az
    asztali a lap tonusara MELYIT (a panel 0.205-nel vilagosabb), a mobil
    fole EMEL (0.215 a 0.17-es lapon). Egy sima "ket ertek van" nem lett
    volna eleg gyanu ahhoz, hogy megnezzuk, miben kulonboznek.

    === ES EGY NYITOTT ELTERES A VILAGOS VILAGBAN, KIMONDVA ===

    Ez a doboz a `--terv-hatter`-t viseli, es a SOTET lapon ez BETURE pontos:
    ott a melyedes es a lap alapja UGYANAZ az ertek (mindketto 0.17). A
    vilagos lapon viszont NEM ugyanaz:

      2a  lap alapja  oklch(0.17 0.016 250)   doboz  oklch(0.17 0.016 250)
      1b  lap alapja  oklch(0.99 0.004 80)    doboz  oklch(0.965 0.008 70)

    (A dobozt az ALAKJA azonositja mind a ket lapon: `padding:14px` es
    `gap:6px` -- ugyanaz a ketto, amit ez a komponens visel.)

    Vagyis vilagosban a terv egy KULON, sotetebb erteket ad a doboznak, mi
    pedig a lap alapjat adjuk neki. A sotet lapon a ketto veletlenul egybeesik,
    es epp ezert nem latszik a hiba onmagaban.

    NEM JAVITOM, mert az uj token-ertek kerdese, nem elrendezes -- es mert a
    sotet oldal ma helyes. Merve 2026-09-08; ha valaki hozzanyul, ez a ket sor
    a kiindulas.
  */
  return (
    <div
      className="flex flex-col gap-[6px] p-[14px]"
      style={{ background: "var(--terv-hatter)" }}
      data-testid="elerhetoseg-melyedes"
    >
      {typeof keszlet === "number" ? (
        <div
          className="flex items-baseline justify-between gap-4 text-[13.5px]"
          data-testid="vaz-keszlet"
        >
          <span style={{ color: "var(--terv-szoveg-halvany)" }}>
            {t("product.stockLabel")}
          </span>
          <span>
            {keszlet === 1
              ? t("product.lastOne")
              : t("product.pieces", { count: keszlet })}
          </span>
        </div>
      ) : null}
      {atvetelSor}
      {eloAllatSor}
      {minimumSor}
    </div>
  )
}

/**
 * 8. doboz: VALTOZAT-VALASZTO.
 *
 * A harom allapot (valodi valaszto / ott all de nem valaszthato / meg sem
 * jelenik) VALTOZATLAN, a `ProductActions` torzsebol kerult ide, betuhiven.
 * A ket feltetel indoka is valtozatlan, es a `product-actions/index.tsx`
 * fejlece orzi a teljes levezetest -- ide csak a rovid alak kerul, hogy a ket
 * peldany ne csusszon el egymastol.
 */
export function ValasztoDoboz() {
  const a = useVasarlas()
  if (!a) return null
  if (a.uniquePiece) return null
  /*
   * EGY ERTEKKEL NINCS MIBOL VALASZTANI, es ezt a KOZOS predikatum mondja meg
   * -- ugyanaz, amit a vaz slot-feltetele hiv. Ha a ket hely kulon szamolna,
   * a vaz TELINEK jelolne egy uresen rajzolo dobozt.
   */
  if (!vanValaszthatoOpcio(a.product)) return null

  return (
    <div className="flex flex-col gap-y-4">
      {(a.product.options || []).map((option) => (
        <div key={option.id}>
          <OptionSelect
            option={option}
            current={a.options[option.id]}
            updateOption={a.setOptionValue}
            title={option.title ?? ""}
            data-testid="product-options"
            disabled={
              a.disabled || a.isAdding || (a.product.variants?.length ?? 0) <= 1
            }
          />
        </div>
      ))}
    </div>
  )
}

/**
 * 9. doboz: MENNYISEG ES KOSARBA TETEL.
 *
 * A lap alji sav (14. doboz) NEM ehhez meri magat: az a sav `sticky`, es a
 * gombja UGRIK ide (`#vaz-mennyiseg`), nem onallo kosarba-tetel. Ezert itt
 * nincs `ref` es nincs lathatosag-figyelo -- a regi lap lebego sávja az, ami
 * ilyet igenyelt, es az a `ProductActions`-ben maradt, a regi uton.
 */
/**
 * A LEPTETO MERETEI -- A TERV 1b LAPJAROL MERVE, EGY HELYEN.
 *
 * A magassag SZANDEKOSAN azonos a fo gomb magassagaval (`FO_GOMB_MERET`):
 * a tervben a ket elem egy sorban all, es egy vonalban zar. Ha valaki az
 * egyiket elmozditja, a masikat is mozditania kell -- ezert all a ket szam
 * egymas mellett a fejlecben, nem szet szorva a jelolesben.
 */
export const LEPTETO_GOMB_MERET = "h-[54px] w-[42px] text-lg"
export const LEPTETO_MEZO_MERET = "h-[54px] w-[34px] text-[15px]"

export function MennyisegDoboz() {
  const locale = useLocale()
  const a2 = useA2()
  const t = translator(locale)
  const a = useVasarlas()
  if (!a) return null

  if (!a.selectedVariant) {
    return (
      <div>
        <Button
          disabled
          variant="primary"
          className={a2 ? "w-full flex-1" : "w-full h-10"}
          data-testid="add-product-button"
        >
          {t("product.chooseVariant")}
        </Button>
      </div>
    )
  }

  /*
    A LEPTETO A TERV MERETET VESZI FEL (31183035 negyedik tetele).

    === A MERES, ES HOGY MELYIK LAPON ALL ===

    A lepteto CSAK az 1b (vilagos, lampa) lapon letezik. A 2a (sotet, korall)
    lapon nincs, es ez NEM hiany: egy egyedi peldanybol egy darab van, tehat
    ott nincs mit lepteni. A mi felteteliink (`!a.uniquePiece`) pontosan ezt
    a kulonbseget rajzolja ki, tehat a szerkezet mar egyezett -- csak a
    meretek nem.

        sor       display:flex; gap:10px      (a gomb-sor koze)
        keret     1px solid oklch(0.85 0.008 70)
        - es +    width:42px; height:54px; font-size:18px
        a szam    width:34px; JetBrains Mono; font-size:15px

    === AMIT ATVESZEK, ES AMIT NEM ===

    A GEOMETRIAT atveszem: az 54 a gomb magassaga mellett all, ugyanabban a
    sorban, tehat a ket elem egy vonalban zar. A 42 es a 34 ugyanezt a sort
    tolti ki.

    A SZINEKET NEM. Ket okbol, es a masodik a fontosabb:

    1. A mert ertekek (`oklch(0.85 0.008 70)` keret, `oklch(0.45 0.012 60)`
       jel) kozel allnak a meglevo tokenekhez (`--terv-keret-meleg` vilagos
       0.88, `--terv-szoveg-halvany` vilagos 0.5), de nem egyeznek beture.
    2. ES CSAK EGY VILAGRA VANNAK MERVE. A sotet lapon nincs lepteto, tehat
       a sotet ertekre NINCS meresem. Egy egy-vilagra mert szin beirasa
       ugyanaz a hiba lenne, mint amit a rez-tokeneknel mar egyszer
       elkovettunk: a sotet lapon mert keszlet atkerult a vilagosra is.

    A keret ezert a keszlet sajat tokenjén marad, amig valaki a sotet
    ertekre is ad merest, vagy kimondja, hogy a meglevo token a valasz.

    A MONO BETU KIVETEL, es azert az: a `--terv-betu-mono-lanc` MINDKET
    vilagban ugyanaz (a betukeszlet nem vilagfuggo), tehat ott nincs mit
    kitalalni.
  */
  return (
    <div className="flex gap-[10px]">
      {!a.uniquePiece && (
        <div className="flex items-center rounded-md border border-ui-border-base">
          <button
            type="button"
            aria-label={t("product.qtyDecrease")}
            className={`${LEPTETO_GOMB_MERET} focus-visible:outline focus-visible:outline-2 focus-visible:outline-ui-fg-interactive`}
            onClick={() =>
              a.setQuantity(a.normaliseQuantity(a.quantity - a.quantityStep))
            }
          >
            −
          </button>
          <input
            aria-label={t("product.qty")}
            className={`${LEPTETO_MEZO_MERET} bg-transparent text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-ui-fg-interactive`}
            style={{ fontFamily: "var(--terv-betu-mono-lanc)" }}
            inputMode="numeric"
            value={a.quantity}
            onChange={(event) =>
              a.setQuantity(a.normaliseQuantity(Number(event.target.value)))
            }
            onBlur={() => a.setQuantity(a.normaliseQuantity(a.quantity))}
          />
          <button
            type="button"
            aria-label={t("product.qtyIncrease")}
            className={`${LEPTETO_GOMB_MERET} focus-visible:outline focus-visible:outline-2 focus-visible:outline-ui-fg-interactive`}
            onClick={() =>
              a.setQuantity(a.normaliseQuantity(a.quantity + a.quantityStep))
            }
            disabled={!a.novelheto}
          >
            +
          </button>
        </div>
      )}
      {a.masKosaraban ? (
        <p
          role="status"
          data-testid="foglalt-sor"
          className="text-small-regular text-ui-fg-subtle"
        >
          {t("product.holdHeldByOther", {
            perc: percMulva(a.masKosaraban.until, new Date()),
          })}
        </p>
      ) : null}
      <StockState
        availability={a.availability}
        similarHref={a.similarHref}
        onAddToCart={a.handleAddToCart}
        isAdding={a.isAdding}
        // V2.3 S2b: a mas kosaraban allo darab nem teheto kosarba (a bolt is elutasitana)
        disabled={a.disabled || a.isAdding || !!a.masKosaraban}
        locale={locale}
      />
      {a.kosarVisszajelzes ? (
        <p
          role={a.kosarVisszajelzes.hiba ? "alert" : "status"}
          data-testid="kosar-visszajelzes"
          // a hiba ugyanazzal a szinnel, mint a kosar soran (`ErrorMessage`)
          className={`mt-3 text-small-regular ${
            a.kosarVisszajelzes.hiba ? "text-rose-500" : "text-ui-fg-subtle"
          }`}
        >
          {a.kosarVisszajelzes.szoveg}
        </p>
      ) : null}
    </div>
  )
}

/**
 * A DOA-SOR: AZ ELO MEGERKEZESI GARANCIA.
 *
 * === A FORRAS, SZO SZERINT ===
 *
 * A tervlap 2a (elo allat) szakaszaban, a "Kosárba" alatti gombsor utan:
 *
 *     <div style="margin-top:16px;padding-top:16px;
 *                 border-top:1px solid oklch(0.28 0.014 250);
 *                 display:flex;gap:12px;font-size:13px;
 *                 color:oklch(0.78 0.012 250);line-height:1.55">
 *       <span style="font-family:'JetBrains Mono',monospace;
 *                    color:oklch(0.68 0.13 45);letter-spacing:0.1em">DOA</span>
 *       <span>Élő megérkezési garancia: ...</span>
 *
 * (`exchange/design-balazs/termeklap-1b-es-2a-2026-09-07.html`)
 *
 * === AMI TOKENBOL JON, ES AMI NEM ===
 *
 *     keret          oklch(0.28 0.014 250)  =  --terv-keret        (sotet)
 *     a DOA szo      oklch(0.68 0.13 45)    =  --terv-kiemel-tinta (sotet)
 *     a mondat       oklch(0.78 0.012 250)  =  NINCS ILYEN TOKEN
 *
 * A harmadikra a legkozelebbi token a `--terv-szoveg-halvany`, ami soteten
 * `oklch(0.72 0.012 250)` -- kozel, de nem egyezik beture.
 *
 * NEM VEZETEK BE RA UJ TOKENT, es ez ugyanaz az indok, mint a lepteto
 * szineinel nehany sorral feljebb: ez a sor CSAK a 2a lapon letezik, tehat a
 * 0.78 EGY VILAGRA van merve. Egy egy-vilagra mert ertek tokenne emelese
 * pontosan az a hiba, amit a rez-tokeneknel mar egyszer elkovettunk. Ha
 * valaki a vilagos ertekre is ad merest -- vagy kimondja, hogy a meglevo
 * token a valasz --, akkor ez a bekezdes valtozik, nem bovul.
 *
 * === MIT NEM HOZTAM AT UGYANEBBOL A BLOKKBOL ===
 *
 * A DOA-sor FOLOTT ket gomb all a terven ("Foglalás 48 órára", "Kérdésem
 * van"). Azokat SZANDEKOSAN nem epitettem meg: mind a ketto MUVELETET iger
 * (foglalas, kapcsolatfelvetel), es egyikhez sincs ma se vegpontunk, se
 * cimzettunk. Egy gomb, ami nem csinal semmit, rosszabb a hianyanal -- a
 * sajat kartyajukon (`81e4d30f`) all, dontesre varva.
 *
 * A DOA-sor ezzel szemben KIJELENTES: nincs mogotte muvelet, tehat a szoveg
 * megjelenitese a teljes viselkedese.
 *
 * === DE A KIJELENTES PENZUGYI IGERET, ES JOVAHAGYASRA VAR ===
 *
 * "A teljes vetelarat visszateritjuk" -- ez a mondat a vevo fele tett igeret,
 * nem elrendezes. Sem a SZOVEGET, sem a HATOKORT (mely termekekre all) nem
 * hagyhatjuk jova magunk kozott, meg akkor sem, ha szo szerint a tervlaprol
 * valo. (acrobot, 2026-09-09 19:13; kartya `61f9b067`.)
 *
 *   a teszt bolton   LATSZHAT
 *   eles boltba      NEM MEHET KI, amig Balazs jova nem hagyja
 *
 * A hatokor felteveserol a `lap-vaz/valodi-tartalom.tsx` szol, ott, ahol a
 * feltetel all.
 */
export const DOA_JELOLES = "DOA"
export const DOA_MONDAT =
  "Élő megérkezési garancia: 2 órán belüli fotós bejelentéssel a teljes vételárat visszatérítjük."

/**
 * A KISZERELES SORA -- ES EZ A HELYE ACROBOT DONTESE, NEM A TERVE.
 *
 * === MIERT KERULT KI AZ ELERHETOSEG-REKESZBOL ===
 *
 * Az a rekesz a sajat varakozo felirata szerint "Keszlet, szallitas, bolti
 * atveteel" -- mind a harom ELERHETOSEG. A kiszereles nem az: a termek adata, es
 * ugyanugy igaz akkor is, ha nincs keszleten. (acrobot dontese, 2026-09-10.)
 *
 * === ES AZ UJ HELYE SEM A TERVBOL JON, EZERT KI KELL MONDANI ===
 *
 * A "Kiszereles" szo es a "Mennyiseg" fogalom NULLA talalat a tervfajlban,
 * mindket alakban (picasso merese, 2026-09-10). A terv tehat ezt a mezot NEM
 * ismeri, es nincs kimondott helye. A dontes ezert acrobote, 2026-09-10-en:
 *
 *     egyedi peldany   ->  a Brutto ar sor melle (ott nincs lepegeto, mindig 1 db)
 *     minden mas       ->  a mennyiseg-lepegeto koré (ott all az a kerdes,
 *                          hogy mennyit veszek)
 *
 * HA A TERV KESOBB BOVUL ES MAST MOND, A TERV NYER. Ez a bekezdes azert all itt,
 * hogy a kovetkezo olvaso ne tervnek nezze, amit nem a terv mond.
 *
 * A JELOLES BETUHIVEN AZ, AMI AZ ELERHETOSEG-DOBOZBAN VOLT (cimke-ertek par,
 * 13,5 pixel), es az allitasai is atkerultek -- nem uj sor keszult, hanem
 * ugyanaz all masutt.
 */
export function KiszerelesSor({ kiszereles }: { kiszereles?: string | null }) {
  const t = translator(useLocale())
  // A SZAMJEGY NELKULI ERTEK MERTEKEGYSEG, NEM KISZERELES (acrobot 72071, 2026-12-14): az `unas_unit` mind az 1492 termeknel "db", a sor "Kiszerelés ... db"-t irt ki, ami nem informacio.
  // Ha egyszer valodi kiszereles jon ("475 g", "1 db"), a sor magatol visszajon.
  if (!kiszereles || !/\d/.test(kiszereles)) return null

  return (
    <div
      className="flex items-baseline justify-between gap-4 text-[13.5px]"
      data-testid="vaz-egyseg"
    >
      <span style={{ color: "var(--terv-szoveg-halvany)" }}>
        {t("product.packSize")}
      </span>
      <span className="font-semibold">{kiszereles}</span>
    </div>
  )
}

/**
 * AZ AR ALATTI KIS SOR: "Brutto ar · Cikkszam · Egyedi peldany, nem potolhato".
 *
 * TISZTA MEGJELENITES, ugyanaz az elv, mint a tobbi doboznal ebben a fajlban: a
 * hivo donti el, mi all benne, ez a fuggveny csak kirajzol.
 *
 * === A TIPOGRAFIA MERVE, NEM BECSULVE ===
 *
 * A tervfajl HAROM helyen hordozza ezt a sort (2a, 1a es 1b), es MINDHAROM
 * helyen egyforma: 12,5 px, 400-as vastagsag, Space Grotesk, normal betukoz es
 * sormagassag. (Merve 2026-09-10, nautilus, a tervfajl renderelesevel.)
 *
 * A SZIN viszont laponkent MAS, es szandekosan NEM vezetek be ra uj tokent:
 *
 *     terv 2a (sotet)    oklch(0.7 0.014 250)     a mi tokenunk: oklch(0.72 0.012 250)
 *     terv 1b (vilagos)  oklch(0.48 0.012 60)     a mi tokenunk: oklch(0.5 0.012 60)
 *
 * Mindket vilagban a `--terv-szoveg-halvany` a legkozelebbi, es a kulonbseg a
 * masodik tizedesben all. Egy 0,02-es elteresert uj tokent felvenni pontosan az
 * a hiba, amit a rez-tokeneknel mar egyszer elkovettunk -- es amirol nehany
 * szaz sorral feljebb ez a fajl mar egyszer nyilatkozik. Ha valaki a kulonbsegre
 * ad meresi indokot, ez a bekezdes valtozik, nem bovul.
 *
 * === AMI SZANDEKOSAN NINCS BENNE ===
 *
 * A terv 1b lapjan ugyanez a sor igy folytatodik: "Legalacsonyabb ar az elmult
 * 30 napban: 319 900 Ft". Az EU Omnibus-kovetelmeny. NEM ebben a sorban all: az
 * `OmnibusSor` rajzolja az ar alatt (V0.2, 2026-11-04), a valtozat metaadatabol, amit az OS
 * ir az arcsokkentes elotti 30 nap legalacsonyabb arabol. Itt tovabbra sem all.
 *
 * Ugyanigy kimarad a "27% afaval" es a "Kedvezmeny: -30 000 Ft": mindketto
 * SZAMOT allit, es egyikhez sincs meresem arrol, hogy a bolt ugyanazt szamolja.
 */
export function ArAlattiSor({
  cikkszam,
  egyediPeldany,
}: {
  cikkszam?: string | null
  egyediPeldany?: boolean
}) {
  const t = translator(useLocale())
  /*
   * A "Brutto ar" MINDIG all, a masik ketto adattol fugg. Ezert nem tomb-
   * osszefuzes hatarertekekkel: a kozepso pont ott jelenik meg, ahol tenylegesen
   * ket resz kozott all -- kulonben egy cikkszam nelkuli termeken a sor
   * "Brutto ar ·" alakban vegzodne.
   */
  const reszek = [
    t("product.grossPrice"),
    cikkszam ? t("product.sku", { sku: cikkszam }) : null,
    egyediPeldany ? t("product.uniqueNote") : null,
  ].filter((x): x is string => Boolean(x))

  return (
    <p
      className="text-[12.5px]"
      style={{
        marginTop: "8px",
        color: "var(--terv-szoveg-halvany)",
        fontFamily: "var(--terv-betu-fo-lanc)",
      }}
      data-testid="vaz-ar-alatti-sor"
    >
      {reszek.join(" · ")}
    </p>
  )
}

export function DoaGarancia() {
  const t = translator(useLocale())
  return (
    <div
      className="flex gap-3 text-[13px]"
      style={{
        marginTop: "16px",
        paddingTop: "16px",
        borderTop: "1px solid var(--terv-keret)",
        color: "var(--terv-szoveg-halvany)",
        lineHeight: "1.55",
      }}
      data-testid="doa-garancia"
    >
      <span
        style={{
          fontFamily: "var(--terv-betu-mono-lanc)",
          color: "var(--terv-kiemel-tinta)",
          letterSpacing: "0.1em",
        }}
        data-testid="doa-jeloles"
      >
        {DOA_JELOLES}
      </span>
      <span>{t("product.doaSentence")}</span>
    </div>
  )
}
