import MegnezettJegyzo from "@modules/products/components/megnezett-jegyzo"
import { NezettTermekJelzo } from "@modules/sutyerak/nezett-termek-jelzo"
import React, { Suspense } from "react"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import { BTN_PRIMARY, BTN_SECONDARY } from "@modules/common/megjelenes"

import ImageGallery from "@modules/products/components/image-gallery"
import { kepAltok } from "@modules/products/components/image-gallery/kep-alt"
import ProductActions from "@modules/products/components/product-actions"
import NemregNezted from "@modules/products/components/nemreg-nezted"
import RelatedProducts from "@modules/products/components/related-products"
import CsomagTartalom from "@modules/products/components/csomag-tartalom"
import { kiegeszitoAzonositok } from "@modules/products/components/related-products/gondozott-kapcsolatok"
import Erkezik from "@modules/products/components/erkezik"
import SzoljHasonlo from "@modules/products/components/szolj-hasonlo"
import ProductInfo from "@modules/products/templates/product-info"
import ProductBreadcrumb from "@modules/products/components/product-breadcrumb"
import SkeletonRelatedProducts from "@modules/skeletons/templates/skeleton-related-products"
import { notFound } from "next/navigation"
import { HttpTypes } from "@medusajs/types"

import {
  anyVariantPurchasable,
  availabilityOf,
  inventoryKnownOf,
  keszletSor,
  similarItemsHref,
  variantPriced,
  termekCsakUtanrendelesre,
  uniquePieceOf,
} from "@modules/products/components/stock-state/availability"

import SavVasarlas from "./a2-lap/ragados-vasarlas"
import ProductActionsWrapper from "./product-actions-wrapper"
import EloAllatAtvetel from "./a2-lap/elo-allat-atvetel"
import A2Szallitas from "./a2-lap/szallitas"
import MuszakiLap, { galeriatAdunkAt, hasznaljaVazat } from "./muszaki-lap"
import type { TermekTudas } from "@lib/data/product-knowledge"
import VasarlasKeret from "./vasarlas-keret"
import { localeOf } from "@lib/i18n/locale"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import ProductPrice from "@modules/products/components/product-price"
import RagadosSav from "@modules/products/components/lap-vaz/ragados-sav"
import SutyerakTermekcsik from "@modules/sutyerak/termekcsik"
import ZaroSor from "@modules/products/components/lap-vaz/zarosor"
import { cikkszam } from "@modules/products/components/lap-vaz/valodi-tartalom"
import { besorolasUt } from "@lib/util/kategoria-fa"
import {
  arrivalOrderable,
  arrivalShown,
  livestockArrivalOf,
  shopDay,
} from "@lib/util/livestock-arrival"
import { erkezesUrlapKell, szoljUrlapKell } from "@lib/util/szolj-hasonlo"
import { vilagaTermeknek } from "@modules/products/components/lap-vaz/vilag-valto"

type ProductTemplateProps = {
  product: HttpTypes.StoreProduct
  region: HttpTypes.StoreRegion
  countryCode: string
  images: HttpTypes.StoreProductImage[]
  categories: HttpTypes.StoreProductCategory[]
  /** A termek-tudas az OS vetitesebol (PD-014); a muszaki lap mutatja. */
  tudas?: TermekTudas | null
  /**
   * A cimbol jovo valtozat (`?v_id=`; FE-7 3. resz: a `_v` belso ut adja).
   * Balazs SEO dontes, 2. pont: kozvetlen megnyitaskor mar a kiszolgalt
   * HTML-ben a helyes valtozat alljon.
   */
  valtozatId?: string
  /**
   * AZ A V2 ARCULAT (card e9517f61, `/uj-termek`, nem indexelt elonezet): a kapcsolodo sorok (kiegeszitok, hasonlok) az A mockup kartyait kapjak (egy kattintasos "Kosarba"), es
   * egy "Nemreg nezted" sor zarja a lapot. Alapertelmezes: nincs, a regi utak valtozatlanok.
   */
  arculat?: "a2"
}

const ProductTemplate: React.FC<ProductTemplateProps> = async ({
  product,
  region,
  countryCode,
  images,
  categories,
  tudas,
  valtozatId,
  arculat,
}) => {
  if (!product || !product.id) {
    return notFound()
  }

  const locale = localeOf(countryCode)
  const t = await vevoiForditas(locale)

  /**
   * A SAV CSELEKVESE UGYANAZT AZ ALLAPOTOT KAPJA, MINT A FO OSZLOP.
   *
   * A `ragadosSavAllapota` ugyanazt az `availabilityOf` dontest futtatja, csak a
   * VALTOZAT NELKULI bemenettel -- az indoklas a fuggvenyek fejleceben all.
   * Azert ITT szamolom es nem a JSX-ben, hogy egyetlen ertek legyen belole: ket
   * kulon szamitas ket kulon valaszt adhatna ugyanarra a kerdesre.
   */
  const ragadosSavAllapota = availabilityOf({
    inStock: anyVariantPurchasable(product),
    uniquePiece: uniquePieceOf(product.metadata),
    inventoryKnown: inventoryKnownOf(product),
  })

  /**
   * AZ UTON LEVO ELO ALLAT (V2.6 S3b): a termek metaadataban a `livestock_arrival` kulcs (az OS irja), csak ha a termek most
   * nem kaphato. A BLOKK FUGGVENY (mint a cselekves lent): a ket helyen, ahol a lapba kerul, kulon peldany, nem egy
   * valtozoba tett JSX, ami ugyanazt az azonositot vinne mindkettore.
   */
  const erkezes = livestockArrivalOf(product.metadata)
  const erkezesLatszik =
    erkezes !== null &&
    arrivalShown(erkezes, ragadosSavAllapota, termekCsakUtanrendelesre(product))
  /** Kaphato (utanrendelessel) es erkezik: "Rendelheto, varhato erkezes", es az ertesito urlap ilyenkor nem all. */
  const erkezesRendelheto = arrivalOrderable(ragadosSavAllapota)
  const erkezikBlokk = () =>
    erkezes ? (
      <Erkezik
        erkezes={erkezes}
        termekId={product.id}
        rendelheto={erkezesRendelheto}
        urlap={erkezesUrlapKell(!erkezesRendelheto)}
        ma={shopDay()}
        locale={locale}
      />
    ) : null

  /**
   * A CSELEKVES FUGGVENY, NEM VALTOZO -- ES EZ NEM STILUS.
   *
   * A ket also elem (mobil sav, asztali zarosor) UGYANAZT a cselekvest viseli,
   * es egyszerre soha nem latszik. De MIND A KETTO ott all a fában, tehat ha
   * ugyanazt a `data-testid` erteket kapnak, a `getByTestId` KET talalatra
   * hasal el -- es a lap kirajzolasa attol meg helyes lenne. Egy valtozoba tett
   * JSX ugyanazt az azonositot vinne mind a ket helyre; egy fuggveny elotagot
   * kap.
   */
  /*
    A v2 (Picasso 73165, Gomb-szintek): a ragados sav es a zarosor gombja is a KOZOS szint (egy forras, nem a `--terv-kiemel` inline szin): a "Kosarba" az elsodleges (#e8672a, 52 px, 19/700, a hely szelessegeben), a
    "Hasonlo" a masodlagos. A regi oldal valtozatlan (kapcsolo nelkul a regi osztalyok es szinek).
  */
  const a2 = a2Aktiv(process.env)
  // ar nelkul a bolt nem enged kosarba: a sav sem kinalhatja (`variantPriced`)
  const vanAr = !!product.variants?.some((v) => variantPriced(v))
  const kosarbaTeheto = ragadosSavAllapota === "KAPHATO" && vanAr
  const alsoCselekves = (elotag: string) =>
    kosarbaTeheto ? (
      <a
        href="#vaz-mennyiseg"
        data-testid={`${elotag}-ugras`}
        className={
          a2
            ? `${BTN_PRIMARY} w-full`
            : "flex h-[50px] items-center px-6 text-[15px] font-semibold lg:px-[26px]"
        }
        style={
          a2
            ? undefined
            : {
                background: "var(--terv-kiemel)",
                color: "var(--terv-kiemel-szoveg)",
              }
        }
      >
        {t("cart.add")}
      </a>
    ) : ragadosSavAllapota === "ELADVA" ? (
      <LocalizedClientLink
        href={similarItemsHref(product)}
        data-testid={`${elotag}-hasonlo`}
        className={
          a2
            ? `${BTN_SECONDARY} w-full`
            : "flex h-[50px] items-center border px-6 text-[15px] font-semibold lg:px-[26px]"
        }
        style={
          a2
            ? undefined
            : {
                borderColor: "var(--terv-keret)",
                color: "var(--terv-szoveg)",
              }
        }
      >
        {t("product.similarItems")}
      </LocalizedClientLink>
    ) : (
      <span
        data-testid={`${elotag}-elfogyott`}
        className="flex h-[50px] items-center px-6 text-[15px] font-semibold lg:px-[26px]"
        style={{ color: "var(--terv-szoveg-halvany)" }}
      >
        {ragadosSavAllapota === "KAPHATO"
          ? t("stock.notOrderable")
          : t("stock.outOfStock")}
      </span>
    )

  /**
   * A ZAROSOR NEV-SORA: a termek neve, es utana a cikkszam, ha van.
   *
   * A tervben "A. tenuis „Miami Vice” · A-1042" all, vagyis NEV es CIKKSZAM,
   * kozepponttal elvalasztva. A rovidites (a nemzetsegnev kezdobetuje) a
   * tervlap sajat pelda-szovege, nem szabaly -- a mi nevunk teljes egeszeben
   * all, es a sor `truncate`-el, ha nem fer ki.
   *
   * Ha nincs cikkszam, csak a nev all ott: a kozeppont elvalasztokent
   * ertelmetlen lenne egyetlen elem mellett.
   */
  const zarosorNeve = (termek: HttpTypes.StoreProduct) => {
    const kod = cikkszam(termek)
    return kod ? `${termek.title} · ${kod}` : termek.title
  }

  /**
   * A VAZ BEKOTESE, ES A HATAR, AMIT NEM EN DONTOK EL.
   *
   * A muszaki termek mostantol a TERV szerinti vazat kapja. Az ELO ALLAT lapja
   * VALTOZATLAN marad, mert az murena kore -- a vaz doboz-sorrendje mas, mint a
   * mai lape, es az o lapjat nem irom at anelkul, hogy o ranezett volna.
   *
   * A kaput a `hasznaljaVazat` tartja, es allitas all ra (`muszaki-lap.spec`).
   * Amikor murena keszen all, EGYETLEN fuggveny torzse cserel, egy helyen.
   *
   * ES AMI NEM ESIK KI: a kepgaleria es a vasarlasi resz UGYANAZ a komponens,
   * amit a mai lap hasznal -- a vaz slotjaiba adjuk at oket, nem ujraepitve.
   * Igy murena harom keszlet-allapota, a jelveny es a lepteto valtozatlanul
   * mukodik a vazon belul is.
   */
  if (hasznaljaVazat(product, categories)) {
    /*
      A VILAGOS (MUSZAKI) LAP A 192:57 SZERINT (P2, 3b): a kapcsolodo
      termekek a keret kartyajat kapjak, a zarosor masodik sora a keszletet
      (193:206). A sotet (2a) lap a P3-ig valtozatlan.
    */
    const vilagosLap = vilagaTermeknek(product, categories) === "vilagos"
    return (
      <>
        {/* the shop chat learns which product is open */}
        <NezettTermekJelzo
          nev={product.title ?? ""}
          handle={product.handle ?? ""}
        />
        {/*
          A MORZSAMENU MAR NEM ITT ALL, HANEM A VAZON BELUL (2026-09-08).

          Eddig ebben a `content-container` dobozban allt, a vaz FOLOTT, tehat
          a vilagos lapon -- a sotet felulet alatta kezdodott. A tervben a
          sotet felulet a morzsamenuvel kezdodik, ezert slotkent megy at.

          A MASIK AG (elo allat) VALTOZATLAN: ott a morzsamenu tovabbra is a
          sablonban all, mert ott nincs teljes szelessegu sotet felulet, ami ala
          be lehetne vinni.
        */}
        {/*
          A VASARLASI ALLAPOT A LAP FOLE KERUL, ES A TARTALEK UGYANAZ A VAZ.

          Eddig a `ProductActions` EGY slotba ment, tehat a Suspense is egy
          dobozt fedett. A terv viszont NEGY dobozra bontja a jobb oszlopot, es
          mind a negy UGYANAZT az allapotot olvassa -- az allapot tehat mind a
          negy folott kell, hogy alljon.

          A TARTALEK NEM URES LAP: ugyanaz a tizennegy doboz, `vasarlasAktiv`
          nelkul, vagyis a negy doboz a varakozo szoveget mutatja, es a tobbi
          tiz mar a helyen all. A hasonlo lista a tartalekbol kimarad, hogy a
          lekerdezese ne induljon el ketszer.
        */}
        <Suspense
          fallback={
            <MuszakiLap
              tartalek
              arculat={arculat}
              locale={locale}
              product={product}
              kategoriak={categories}
              tudas={tudas}
              morzsaResz={
                <ProductBreadcrumb
                  product={product}
                  categories={categories}
                  locale={locale}
                />
              }
              fotoResz={
                galeriatAdunkAt(product, categories) ? (
                  <ImageGallery
                    images={images}
                    nev={product.title}
                    uniquePiece={uniquePieceOf(product.metadata)}
                    elkelt={ragadosSavAllapota === "ELADVA"}
                    altok={kepAltok(product.metadata)}
                    igeretOsztaly="max-lg:px-4"
                  />
                ) : undefined
              }
            />
          }
        >
          <VasarlasKeret product={product} valtozatId={valtozatId}>
            <MuszakiLap
              arculat={arculat}
              szallitasResz={
                arculat === "a2" ? (
                  /* a live animal: no carrier lines, one "Csak személyes átvétel" box (the proposal of 2026-12-14, the part both variants share) */
                  vilagaTermeknek(product, categories) === "sotet" ? (
                    <EloAllatAtvetel countryCode={countryCode} />
                  ) : (
                    <Suspense fallback={null}>
                      <A2Szallitas
                        productId={product.id}
                        countryCode={countryCode}
                        boltiAtvetel={anyVariantPurchasable(product)}
                      />
                    </Suspense>
                  )
                ) : undefined
              }
              szalagResz={
                /* the photo of a unique LIVE piece is the piece itself (WYSIWYG): the ribbon says so, but only while the piece can be bought (a sold one is not "yours") */
                arculat === "a2" &&
                vilagaTermeknek(product, categories) === "sotet" &&
                uniquePieceOf(product.metadata) &&
                anyVariantPurchasable(product)
                  ? t("ujKezdolap.thisPiece")
                  : undefined
              }
              product={product}
              locale={locale}
              kategoriak={categories}
              tudas={tudas}
              morzsaResz={
                <ProductBreadcrumb
                  product={product}
                  categories={categories}
                  locale={locale}
                />
              }
              vasarlasAktiv
              hasonloResz={
                <div data-testid="related-products-container">
                  <Suspense fallback={<SkeletonRelatedProducts />}>
                    {/*
                      A NEM ELERHETO EGYEDI DARAB (V2.4) A VAZON IS: a korall
                      lapja ezt az agat kapja, es a #702 csak a masikba kototte
                      be (merve a teszt kirakaton 2026-11-09: ELADVA lap,
                      hasonlok es urlap nelkul).
                    */}
                    <RelatedProducts
                      product={product}
                      countryCode={countryCode}
                      eladott={ragadosSavAllapota === "ELADVA"}
                      valtozat={vilagosLap ? "1b" : undefined}
                      fejlecNelkul
                      arculat={arculat}
                      /* a kiegeszito dobozban allo termek a hasonlo listabol kimarad (QA, 2026-12-10) */
                      kizarAzonositok={kiegeszitoAzonositok(
                        product.metadata as Record<string, unknown> | null,
                      )}
                      /*
                        A TARTALEK KATEGORIA ITT SZAMOLODIK, ES NEM A
                        KOMPONENSBEN.

                        A termek sajat `categories` tombje csak a LEVEL
                        kategoriakat tartalmazza, az oseiket nem -- a lanc
                        felepitesehez a teljes katalogus kell, es az itt van
                        (`categories`). Ugyanaz a fuggveny adja, mint amibol a
                        besorolas sora keszul, hogy a ket olvaso ne vezesse le
                        ketfele ugyanazt.
                      */
                      tartalekKategoriaId={
                        besorolasUt(product, categories).at(-1)?.id
                      }
                    />
                  </Suspense>
                  {erkezesLatszik ? (
                    erkezikBlokk()
                  ) : szoljUrlapKell(ragadosSavAllapota, product.title) ? (
                    <SzoljHasonlo termekId={product.id} locale={locale} />
                  ) : null}
                </div>
              }
              /**
               * A MASODIK LISTA. UGYANAZ A KOMPONENS, MASIK KULCS.
               *
               * A terv a bal oszlop vegen KET listat ker, es a vaz `kiegeszitok`
               * doboza eddig URESEN allt: a kepesseg megvolt (a vetites irja a
               * `unas_accessory_ids` kulcsot), csak senki nem olvasta.
               *
               * Sajat `data-testid`-t kap, mert a ket doboz kulon allitasokat
               * hordoz -- egy kozos azonositoval egy ures kiegeszito-lista
               * ugyanugy nezne ki, mint egy ures hasonlo-lista.
               */
              kiegeszitoResz={
                <div data-testid="kiegeszito-products-container">
                  <Suspense fallback={<SkeletonRelatedProducts />}>
                    <RelatedProducts
                      product={product}
                      countryCode={countryCode}
                      kapcsolat="kiegeszito"
                      valtozat={vilagosLap ? "1b" : undefined}
                      fejlecNelkul
                      arculat={arculat}
                      /* a termek sajat legmelyebb kategoriajabol semmi (Balazs, 2026-12-10): ugyanaz a fuggveny, mint a hasonlo tartalekaban */
                      sajatKategoriaId={
                        besorolasUt(product, categories).at(-1)?.id
                      }
                    />
                  </Suspense>
                </div>
              }
              /*
            A FOTO SLOT ATADASA -- ITT DOL EL, HOGY A JELVENY MEGMARAD-E.

            A galeria viszi a `UniquePieceBadge`-et az elso kepre es a
            `UniquePiecePromise`-t a galeria ala. A vaz sajat egykepes
            valtozata egyiket sem ismeri, tehat az elo allat lapja a
            koltozeskor CSENDBEN vesztette volna el mind a kettot.

            Hogy melyik lap kapja, azt a `galeriatAdunkAt` mondja meg, es a
            fejlece megindokolja, miert nem mindenki.
          */
              fotoResz={
                galeriatAdunkAt(product, categories) ? (
                  <ImageGallery
                    images={images}
                    nev={product.title}
                    uniquePiece={uniquePieceOf(product.metadata)}
                    elkelt={ragadosSavAllapota === "ELADVA"}
                    altok={kepAltok(product.metadata)}
                    igeretOsztaly="max-lg:px-4"
                  />
                ) : undefined
              }
              /*
            A RAGADOS SAV TARTALMA -- ES AMI BENNE NEM SAJAT.

            A GOMB UGRIK, nem onallo kosarba-tetel (acrobot dontese, 14504). Az
            indok a legerosebb alakjaban: ket kosarba-tetel KULON allapottal azt
            jelentene, hogy a vevo fent beallit harom darabot, lehuz, lent
            megnyom egy gombot, es EGY darab kerul a kosarba. Nem hibazna, csak
            mast csinalna -- es csak a kosarnal derulne ki.

            AZ AR a `ProductPrice` VALTOZAT NELKULI alakja, ami a legolcsobbat
            adja "-tol" alakban, es NEM koveti a valasztast. Ez szandekos: a sav
            akkor latszik, amikor a vevo mar elgorgetett a valaszto mellol, es
            egy ar, ami kovetne a valasztast, olyat allitana, amit a vevo eppen
            nem lat.

            CIMKE NINCS. A tervben "Utolso darab" all ott -- az keszlet-allapot,
            es a muszaki termeken ma nincs ra forrasunk. Kitalalni nem szabad,
            tehat a helye osszemegy.

            ES A GOMB MOSTANTOL KOVETI A FO CSELEKVEST (415f455c, 2026-09-08).
            Korabban FELTETEL NELKUL "Kosárba" allt itt, akkor is, amikor fent
            mar a "Hasonló példányok megnézése" gomb volt: egy elkelt egyedi
            peldany ket kulonbozo dolgot mondott ugyanazon a lapon.

            EZ NEM HIANYZO KEPESSEG VOLT, HANEM SZAKADAS. A harom allapot
            dontese (`availabilityOf`) es a feliratai (`availabilityLabel`,
            `SIMILAR_ITEMS_LABEL`) mar hetek ota alltak, es a fo oszlop hasznalta
            is oket. Ez a sav egyszeruen nem hivta meg egyiket sem. A `StockState`
            fejlece ma is azt allitja, hogy a lap "KET helyen" rajzolja ki ezt a
            dobozt -- az a REGI, ma nem futo agra volt igaz.

            AMIT NEM TESZUNK: a `StockState`-et magat nem hasznaljuk itt, mert az
            kosarba-tetel visszahivast var, ez a gomb pedig UGRIK. A FELIRATOT es
            a CELT vesszuk at, nem a komponenst.
          */
              ragadosResz={
                <>
                  {/* A v2, kaphato allapotban: az IGAZMONDO sav (a termek neve, a mennyisegre szamolt ar, valodi "Kosarba" a savban latszo visszajelzessel); egyebkent a regi / a mai sav */}
                  {a2 && kosarbaTeheto ? (
                    <SavVasarlas
                      nev={product.title ?? ""}
                      egysegAr={
                        <ProductPrice product={product} locale={locale} />
                      }
                    />
                  ) : (
                    <RagadosSav
                      ar={
                        <ProductPrice
                          product={product}
                          locale={locale}
                          halvany={ragadosSavAllapota === "ELADVA"}
                        />
                      }
                      cselekves={alsoCselekves("ragados-sav")}
                    />
                  )}
                  {/*
                    AZ ASZTALI ZAROSOR UGYANAZT A CSELEKVEST VISELI, MAS
                    AZONOSITOVAL.

                    A ket also elem SOHA nem latszik egyszerre (`lg:hidden`
                    kontra `hidden lg:flex`), de MIND A KETTO ott all a fában.
                    Ha ugyanazt a `data-testid` erteket viselnek, a
                    `getByTestId` ketto talalatra hasal el -- es a lap
                    kiralyzasa attol meg helyes lenne. Ezert kap a cselekves
                    elotagot, es ezert fuggveny, nem valtozo: egy valtozoba
                    tett JSX ugyanazt az azonositot vinne mind a ket helyre.
                  */}
                  <ZaroSor
                    kepUrl={product.thumbnail ?? product.images?.[0]?.url}
                    nev={zarosorNeve(product)}
                    /*
                      A CIMKE A KESZLET, ES CSAK A VILAGOS LAPON (P2, 3b, a
                      192:57 193:206 sora szerint).

                      Itt korabban CIMKE NEM allt: a #342 a cselekves-
                      feliratokbol toltotte (a sor ugyanazt mondta, mint a
                      gomb), es pozitiv keszlet-mondatra akkor nem volt
                      forras. Azota van egy elfogadott szabaly ugyanerre a
                      kategoria-kartyan (#396): "Raktáron – N db" csak ott,
                      ahol a termeklap darabszam-szabalya (`scarcityCountOf`)
                      is kiirna, kulonben "Rendelhető" vagy "Nincs raktáron"
                      (`keszletSor`). A sotet lap mobil savja es zarosora a
                      P3-ig cimke nelkul marad.
                    */
                    cimke={
                      vilagosLap ? keszletSor(product, t).szoveg : undefined
                    }
                    ar={
                      <ProductPrice
                        product={product}
                        locale={locale}
                        halvany={ragadosSavAllapota === "ELADVA"}
                      />
                    }
                    cselekves={alsoCselekves("zarosor")}
                  />
                </>
              }
            />
            <SutyerakTermekcsik />
          </VasarlasKeret>
        </Suspense>
        {/*
          A CSOMAG-TERMEK TARTALMA (K4, card b89be7de): a fo termek-resz alatt, a "nemreg nezted" elott. Csak akkor rajzol, ha az OS kikuldte
          az osszetevoket (`unas_package_components`) es legalabb egy megtalalhato a boltban; a nem csomag-termek semmit nem kerdez.
        */}
        <Suspense fallback={null}>
          <CsomagTartalom product={product} countryCode={countryCode} />
        </Suspense>
        {arculat === "a2" ? (
          <NemregNezted
            countryCode={countryCode}
            aktualisHandle={product.handle ?? ""}
          />
        ) : null}
      </>
    )
  }

  /**
   * A REGI AG -- MA EGYETLEN SORA SEM FUT, ES EZ NEM ELIRAS.
   *
   * A `hasznaljaVazat` ma FELTETEL NELKUL igazat ad: vilagos vilagra igaz, es
   * minden mas esetben a kapcsolot adja vissza, ami BE van kapcsolva. Vagyis
   * ide a vezerles nem jut el -- sem a `ProductActions`, sem a
   * `MobileActions`, sem a `ProductActionsWrapper` nem renderelodik.
   *
   * NEM TOROLJUK: ez a visszaut, ha a kapcsolo valaha visszabillen. De a "ma
   * nem fut" allitas magaban ELAVUL, ezert ide tartozik a ket dolog, ami
   * nelkul a kovetkezo olvasonal "torolheto" lesz belole:
   *
   *   MI KAPCSOLJA VISSZA
   *     `ELO_ALLAT_VAZON` a `templates/muszaki-lap/index.tsx` 56. soran.
   *     Ha az hamisra valt, ez az ag AZONNAL el, minden elo allat lapjan.
   *
   *   MIT NEM MER MA SEMMI EZEN AZ AGON
   *     EGYETLEN spec sem rendereli a `ProductTemplate`-et. Ami rola szol
   *     (`muszaki-lap.spec.tsx`), az a FORRAS SZOVEGET olvassa es szamolja --
   *     vagyis zold marad akkor is, ha ez az ag torott. A kapcsolo
   *     visszabillentesekor tehat NINCS halo alatta: az elso dolog egy olyan
   *     allitas legyen, ami RENDERELI.
   *
   *   MI RENDEREL ROSSZUL, AMINT FELEBRED
   *     A `RelatedProducts` fejlece (`Hasonlo termekek`) egy BEIRT vilagos
   *     szurke erteken all (`text-gray-600`, a komponens 88. sora). Az elo ag
   *     ezt nem mutatja, mert a vaz aga a `fejlecNelkul` kapcsoloval hivja --
   *     EZ az ag viszont kapcsolo nelkul hivja, tehat a fejlec megjelenik, es
   *     a sotet lapon vilagos szurke szoveg lesz sotet hatteren.
   *
   *     Merve 2026-09-08, import-lezarassal a sablon belepesi pontjabol: ez az
   *     EGYETLEN olyan beirt szin-ertek, amit a visszagordules KAPCSOL BE. A
   *     tobbi 21, ami a sotet lapon ma is renderel, mindket agon ugyanaz (a
   *     `common/components/ui` Button es Container ertekei, a mobil sav, a ket
   *     varakozo vaz es a valaszto vonal) -- azok nem ehhez a kapcsolohoz
   *     tartoznak, es nem is a termeklap sajatjai.
   *
   *     AMIERT EZ ITT ALL, ES NEM EGY KARTYAN: a visszagordules az a pillanat,
   *     amikor a legkevesbe nezi meg valaki a szineket -- baj van, vissza kell
   *     allni. Aki akkor atbillenti a kapcsolot, ezt a fejlecet olvassa, nem
   *     egy hetekkel korabbi meresi jelentest.
   *
   * ES AMIERT EZ MA MEGIS SPOROL: aki egy javitast vegez a termeklapon, ezen az
   * agon NEM kell atvezetnie. Egy "ott is javitani kell" kor felesleges --
   * egeszen addig, amig a kapcsolo all.
   *
   *   MIKOR TOROLHETO EZ AZ AG (acrobot dontese, msg 14964)
   *     Egy visszaut FELTETEL NELKUL orokre megmarad, ezert a feltetel itt all,
   *     nevesitve. Mind a HAROM kell, nem barmelyik:
   *
   *       1. a teszt kirakat telepitese KIMENT
   *       2. a lapon VISSZAMERVE mind a harom nautilus-fele allitas a VART
   *          erteket adja
   *       3. Balazs LATTA a lapot, es nem kert visszaallast
   *
   *     Igy a kovetkezo olvaso (vagy mi magunk, ket het mulva) nem azt kerdezi,
   *     hogy "kell-e meg ez", hanem hogy "teljesult-e a harom" -- es az utobbi
   *     MERHETO, az elobbi velemeny.
   */
  return (
    <>
      <MegnezettJegyzo
        handle={product.handle ?? ""}
        title={product.title ?? ""}
      />
      {/* the shop chat learns which product is open */}
      <NezettTermekJelzo
        nev={product.title ?? ""}
        handle={product.handle ?? ""}
      />
      <div className="content-container pt-6">
        <ProductBreadcrumb
          product={product}
          categories={categories}
          locale={locale}
        />
      </div>
      <div
        className="content-container  flex flex-col small:flex-row small:items-start py-6 relative"
        data-testid="product-container"
      >
        <div className="flex flex-col small:sticky small:top-48 small:py-0 small:max-w-[300px] w-full py-8 gap-y-6">
          <ProductInfo product={product} />
          {/*
            ITT KET FUL ALLT, ES MIND A KETTO KIKERULT (2026-09-07).

            "Shipping & Returns": harom KESZ IGERETET tett a vevonek --
            3-5 munkanapos kiszallitas, csere ha "nem jo a meret", es kerdes
            nelkuli visszakuldes. A masodik ruhaboltbol valo, a harmadik pedig
            elo allatra is allt volna. Ma NINCS jovahagyott szovegunk, tehat a
            helyes allapot az, hogy nincs ott semmi: egy hianyzo ful HANGOS
            (valaki keresi es szol), egy rossz igeret NEMA -- addig all ott,
            amig egy vevo nem hivatkozik ra.

            "Product Information": ot mezot mutatott (Material, Country of
            origin, Type, Weight, Dimensions), es a vetitesunk EGYIKET SEM
            kuldi -- merve: nulla ertekadas mind a hatra, kontroll a `title`
            harom ertekadasaval. Ot gondolatjel allt volna minden termeken.
            A tomeget ezen felul SZANDEKOSAN nem visszuk fel (Balazs dontese).

            Ami visszakerul, az egyesevel kerul vissza, amikor van mit mutatni.
            A szallitasi es visszakuldesi szoveg a mai boltunkban LETEZIK
            (ASZF, Elallasi tajekoztato, Szallitas oldal): atemeles lesz.
          */}
        </div>
        <div className="block w-full relative">
          <ImageGallery
            images={images}
            nev={product.title}
            uniquePiece={uniquePieceOf(product.metadata)}
            elkelt={ragadosSavAllapota === "ELADVA"}
            altok={kepAltok(product.metadata)}
          />
        </div>
        <div className="flex flex-col small:sticky small:top-48 small:py-0 small:max-w-[300px] w-full py-8 gap-y-12">
          <Suspense
            fallback={
              <ProductActions
                disabled={true}
                product={product}
                region={region}
                valtozatId={valtozatId}
              />
            }
          >
            <ProductActionsWrapper
              id={product.id}
              region={region}
              valtozatId={valtozatId}
            />
          </Suspense>
        </div>
      </div>
      <div
        className="content-container my-16 small:my-32"
        data-testid="related-products-container"
      >
        <Suspense fallback={<SkeletonRelatedProducts />}>
          {/*
            A NEM ELERHETO EGYEDI DARAB (V2.4): a most kaphato hasonlok, elol az
            azonos faj; kapcsolat nelkul a legmelyebb kategoria a tartalek, kulonben
            egy kapcsolat nelkuli korall lapjan semmi nem allna a gomb helyett.
          */}
          <RelatedProducts
            product={product}
            countryCode={countryCode}
            eladott={ragadosSavAllapota === "ELADVA"}
            tartalekKategoriaId={
              ragadosSavAllapota === "ELADVA"
                ? besorolasUt(product, categories).at(-1)?.id
                : undefined
            }
          />
        </Suspense>
        {/*
          "SZOLJ, HA JON HASONLO" (V2.4): a nem elerheto egyedi darab FAJARA, csak ha
          a cim fajt nevez, es csak a kapcsolo mogott (a hozzajarulas es a level
          szovege nem vegleges).
        */}
        {erkezesLatszik ? (
          erkezikBlokk()
        ) : szoljUrlapKell(ragadosSavAllapota, product.title) ? (
          <SzoljHasonlo termekId={product.id} locale={locale} />
        ) : null}
      </div>
    </>
  )
}

export default ProductTemplate
