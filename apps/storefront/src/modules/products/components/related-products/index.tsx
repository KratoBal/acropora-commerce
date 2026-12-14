import { listProducts } from "@lib/data/products"
import { getRegion } from "@lib/data/regions"
import { translator } from "@lib/i18n/dictionary"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { localeOf } from "@lib/i18n/locale"
import { termeklistaMezok } from "@lib/util/termeklista-mezok"
import { vilagaTermeknek } from "@modules/products/components/lap-vaz/vilag-valto"
import { ELADOTT_LAP_MEZOK, kaphatoHasonlok } from "@lib/util/eladott-darab"
import { HttpTypes } from "@medusajs/types"
import Product from "../product-preview"
import A2Kartya from "./a2-kartya"
import KapcsolatKartya from "./kapcsolat-kartya"
import {
  KAPCSOLAT_HATAR,
  KIEGESZITO_OLVASAS_HATAR,
  kapcsolatForras,
  kertSorrendben,
  kiegeszitoAzonositok,
} from "./gondozott-kapcsolatok"

type RelatedProductsProps = {
  product: HttpTypes.StoreProduct
  countryCode: string
  /**
   * SAJAT FEJLEC NELKUL, HA MAR VAN CIME A HELYNEK.
   *
   * A starter angol fejlece ("Related products") egy magyar lapon all, es a vaz
   * 13. doboza MAR VISEL magyar cimet a tervbol. A ketto egymas alatt ket cim
   * lenne ugyanannak a listanak. Ez a kapcsolo csak a fejlecet hagyja el; a
   * lista, a lekerdezes es a szures valtozatlan.
   *
   * Alapertelmezesben HAMIS, tehat a mai (elo allat) lap semmit nem valtozik.
   *
   * ES EZERT NEM HOLT KOD A FEJLEC, hanem forditando: merve az elo lapon
   * (2026-09-07, acropora-divaricata), az elo allat termeklapjan MIND A KET
   * felirat megjelenik. Ott nincs vaz, tehat nincs doboz-cim, tehat az
   * elnyomas nem sul el. A muszaki lapon viszont nem latszik.
   */
  fejlecNelkul?: boolean
  /**
   * MELYIK LISTAT MUTATJA. Ket KULONBOZO dolog, nem egy dolog ket valtozata:
   * egy termeknek lehet hasonloja kiegeszito nelkul es forditva.
   *
   * A terv a muszaki lap bal oszlopanak vegen KET listat ker ("Ami meg kellhet
   * hozza" es "Hasonlo lampak"), es a vaznak MINDKETTOHOZ van doboza -- a
   * `kiegeszitok` eddig URESEN allt.
   *
   * ALAPERTELMEZESBEN `hasonlo`, tehat az elo allat lapja betuere valtozatlan.
   */
  kapcsolat?: "hasonlo" | "kiegeszito"
  /**
   * A TARTALEK FORRAS: A TERMEK LEGMELYEBB KATEGORIAJA.
   *
   * Csak a `hasonlo` listara szol, es csak akkor sul el, ha nincs gondozott
   * kapcsolat. A `kiegeszito` lista NEM kap tartalekot: egy kategoria tagjai
   * nem "kellenek hozza" egymashoz, tehat ott a cim valotlan lenne.
   *
   * A hivo szamolja ki (`besorolasUt` utolso eleme), mert ott van a teljes
   * kategoria-katalogus. A termek sajat `categories` tombje csak a LEVEL
   * kategoriakat tartalmazza, az oseiket nem -- ezert nem lehet itt levezetni.
   */
  tartalekKategoriaId?: string | null
  /**
   * A VILAGOS (MUSZAKI) TERMEKLAP A 192:57 SZERINT (P2, 3b): negy oszlop, 24
   * pixeles kozzel, a keret sajat kartyajaval (193:185). Nelkule a korabbi
   * racs es a kozos `ProductPreview` marad.
   */
  valtozat?: "1b"
  /**
   * AZ A V2 TERMEKOLDAL (card e9517f61, `/uj-termek`): `a2` mellett a lista az A mockup kartyait rajzolja (egy kattintasos "Kosarba"), a `valtozat`-tol fuggetlenul. Alapertelmezes: nincs, a regi utak valtozatlanok.
   */
  arculat?: "a2"
  /**
   * AZ ELADOTT EGYEDI DARAB LAPJA (V2.4): csak most kaphato darabok, elol az
   * azonos faj (a cimbol), sajat cimmel, es ures listanal nem tunik el, hanem
   * kimondja, hogy most nincs kaphato hasonlo. A kaphatosaghoz bovebb mezokeszlet
   * kell (`ELADOTT_LAP_MEZOK`), es a kategoriabol tobbet kerunk, mert a szures
   * utan kevesebb marad.
   */
  eladott?: boolean
  /**
   * A MASIK LISTA AZONOSITOI, AMIKET ITT NEM ISMETELUNK (a teszt kirakat QA-ja, 2026-12-10).
   *
   * A muszaki lapon KET lista all egymas alatt: "Ami meg kellhet hozza" (gondozott kiegeszitok, tartalek nelkul) es "Hasonlo termekek"
   * (gondozott hasonlok, vagy a legmelyebb kategoria). Merve 61 lapon: 30-nak van kiegeszito doboza, ebbol 15-nel UGYANAZ a termek a
   * hasonlo dobozban is (az AC Runner 3.2 lapjan a DC Runner 1.3 mindkettoben). Egy termek a ket cim kozul csak az egyiket allithatja:
   * a kiegeszito a SZIGORUBB allitas (valaki gondozottan kapcsolta ide), ezert az ott allo termek a hasonlo listabol KIMARAD, es a
   * hasonlo lista a hatarig toltodik a kategoria tobbi tagjaval. Csak a `hasonlo` listara szol; az eladott-lap (V2.4) valtozatlan.
   */
  kizarAzonositok?: readonly string[]
  /**
   * A TERMEK SAJAT LEGMELYEBB KATEGORIAJA, CSAK A KIEGESZITO LISTANAK (Balazs, 2026-12-10 10:15 UTC: "a kiegeszito doboz ne mutasson semmit a termek sajat legmelyebb
   * kategoriajabol; ha nem marad tartozek, a doboz ne jelenjen meg"). A teszt Medusan mert 8908 kiegeszito hivatkozas 66 %-a a forras sajat kategoriajaba esik (a
   * termekcsalad tagjai, nem tartozekok). Ami ebbe a kategoriaba tartozik, az kimarad; a lista a kesobbi tagokbol a hatarig (12) toltodik (a kiegeszito azonositokat
   * ilyenkor szelesebben olvassuk, `KIEGESZITO_OLVASAS_HATAR`), es ha nem marad tartozek, a doboz nem jelenik meg. A hasonlo lista ezt a tulajdonsagot nem olvassa.
   */
  sajatKategoriaId?: string | null
}

export default async function RelatedProducts({
  product,
  countryCode,
  fejlecNelkul = false,
  kapcsolat = "hasonlo",
  tartalekKategoriaId,
  valtozat,
  arculat,
  eladott = false,
  kizarAzonositok,
  sajatKategoriaId,
}: RelatedProductsProps) {
  const region = await getRegion(countryCode)

  if (!region) {
    return null
  }

  /**
   * A LISTA A GONDOZOTT KAPCSOLATOKBOL JON, ES CSAK ABBOL.
   *
   * ITT KORABBAN A STARTER SZUROJE ALLT: gyujtemeny, cimke, regio,
   * `is_giftcard: false`. Lemertem, mit adott ez MA (2026-09-08, a2fda8d):
   *
   *   collection_id   soha nem allt be -- a boltban NULLA gyujtemeny van
   *   tag_id          soha nem allt be -- a vetites egyetlen tag-et sem ir
   *
   * Marad a regio es az `is_giftcard`, a lapmeret pedig 12. Vagyis a lekerdezes
   * ezt kerdezte: "add az elso tizenket termeket a boltbol, kiveve ezt" -- a
   * doboz cime kozben azt allitotta, hogy hasonlo termekek.
   *
   * Ez nem gyenge tartalom volt, hanem VALOTLAN allitas a vevo fele, es
   * rosszabb az ures doboznal, mert ugy nezett ki, mintha mukodne.
   * (acrobot dontese, msg_id 14892.)
   *
   * A SZABALY VALTOZATLAN: URES SZURO SOHA NEM INDUL. Amit 2026-09-10-en
   * hozzavettunk, az egy MASODIK, VALODI szuro (a legmelyebb kategoria), nem a
   * szuretlen lista visszahozasa -- a kulonbseget a `hasonloForras` fejlece
   * fejti ki.
   */
  // a kiegeszito lista a sajat kategoriabeli tagok kiszurese ELOTT szelesebben olvas: a hosszu listak eleje gyakran csupa termekcsalad-tag
  const kategoriaSzures = kapcsolat === "kiegeszito" && !!sajatKategoriaId
  const metaadat = product.metadata as Record<string, unknown> | null
  const forras = kategoriaSzures
    ? ((): ReturnType<typeof kapcsolatForras> => {
        const azonositok = kiegeszitoAzonositok(
          metaadat,
          KIEGESZITO_OLVASAS_HATAR,
        )
        return azonositok.length > 0
          ? { mod: "gondozott", azonositok }
          : { mod: "nincs" }
      })()
    : kapcsolatForras(kapcsolat, metaadat, tartalekKategoriaId)

  const t = translator(localeOf(countryCode))
  const vevoiT =
    arculat === "a2" ? await vevoiForditas(localeOf(countryCode)) : t
  const nincsKaphato = (
    <div className="product-page-constraint" data-testid="eladott-hasonlok">
      <p className="text-base-regular text-gray-600">
        {t("product.similarNowNone")}
      </p>
    </div>
  )

  if (forras.mod === "nincs") {
    return eladott ? nincsKaphato : null
  }

  // a kiegeszito dobozban mar allo termekek (csak a hasonlo lista kapja): ott a szigorubb allitas all, itt kimaradnak
  const kizart = new Set(kapcsolat === "hasonlo" ? (kizarAzonositok ?? []) : [])
  const kertAzonositok =
    forras.mod === "gondozott"
      ? forras.azonositok.filter((id) => !kizart.has(id))
      : []
  // a gondozott lista minden tagja a masik dobozban all: nincs mit mutatni (a tartalek kategoria NEM lep be: a gondozott lista a dontes)
  if (forras.mod === "gondozott" && kertAzonositok.length === 0) {
    return eladott ? nincsKaphato : null
  }

  const valasz = await listProducts({
    queryParams:
      forras.mod === "gondozott"
        ? {
            id: kertAzonositok,
            limit: kertAzonositok.length,
            ...(eladott ? { fields: ELADOTT_LAP_MEZOK } : {}),
            // a kategoria-szureshez a termekek kategoriai is kellenek (felulirja az alap mezoket: a termeklista-kartya mezoi + a kategoriak)
            ...(kategoriaSzures || (arculat === "a2" && !eladott)
              ? { fields: termeklistaMezok }
              : {}),
          }
        : eladott
          ? {
              category_id: [forras.kategoriaId],
              limit: KAPCSOLAT_HATAR * 4,
              fields: ELADOTT_LAP_MEZOK,
            }
          : /*
            EGGYEL TOBBAT KERUNK, MINT AMENNYIT MUTATUNK.

            A kategoria a termek SAJAT kategoriaja, tehat a valaszban benne
            lesz o maga is, es utana szurjuk ki. Ha pontosan a hatart kernenk,
            a sajat kiszurese egy elemet ELVENNE a listabol -- a doboz
            tizenketto helyett tizenegyet mutatna, es senki nem venne eszre.
          */
            {
              category_id: [forras.kategoriaId],
              // a sajat termek (egy) es a masik dobozban allok (kizart.size) kiszurese utan is a hatarig toltodjon
              limit: KAPCSOLAT_HATAR + 1 + kizart.size,
              // the A v2 card needs the categories to know a live animal (no one-click add to cart on it)
              ...(arculat === "a2" ? { fields: termeklistaMezok } : {}),
            },
    countryCode,
  }).then(({ response }) => response.products)

  const sajatNelkul = valasz.filter(
    (responseProduct) =>
      responseProduct.id !== product.id && !kizart.has(responseProduct.id),
  )

  const rendezett =
    forras.mod === "gondozott"
      ? kertSorrendben(sajatNelkul, kertAzonositok)
      : sajatNelkul
  // a kiegeszitok kozul ami a termek SAJAT legmelyebb kategoriajaban all, kimarad (a kategoria nelkuli valasz-elem marad)
  const kategoriaNelkul = kategoriaSzures
    ? rendezett.filter(
        (elem) =>
          !(elem.categories ?? []).some((k) => k.id === sajatKategoriaId),
      )
    : rendezett
  const products = eladott
    ? kaphatoHasonlok(kategoriaNelkul, product, KAPCSOLAT_HATAR)
    : kategoriaNelkul.slice(0, KAPCSOLAT_HATAR)

  /*
    NULLA HASONLO NEM URES DOBOZ, HANEM HIANYZO SZAKASZ (acrobot kikotese,
    2026-09-10). Egy egyelemu kategoriaban -- ahol csak maga a termek all --
    a szures utan ures lista marad, es akkor a doboz nem renderelodik.

    Merve ugyanaznap: a legkisebb kategoria HAROM elemu, tehat ez ma nem sul
    el. A katalogus viszont valtozik, es egy ures keretes szakasz rosszabbul
    nez ki, mint a semmi.
  */
  if (!products.length) {
    return eladott ? nincsKaphato : null
  }

  return (
    <div className="product-page-constraint">
      {eladott ? (
        <h2
          className="mb-8 text-xl-semi text-ui-fg-base"
          data-testid="eladott-hasonlok-cim"
        >
          {t("product.similarNowTitle")}
        </h2>
      ) : fejlecNelkul ? null : (
        <div className="flex flex-col items-center text-center mb-16">
          <span className="text-base-regular text-gray-600 mb-6">
            {kapcsolat === "kiegeszito"
              ? t("product.accessoriesTitle")
              : t("product.similarTitle")}
          </span>
          <p className="text-2xl-regular text-ui-fg-base max-w-lg">
            {kapcsolat === "kiegeszito"
              ? t("product.accessoriesSub")
              : t("product.similarSub")}
          </p>
        </div>
      )}

      {arculat === "a2" ? (
        <ul
          className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          data-testid="kapcsolat-racs-a2"
        >
          {products.map((product) => (
            <li key={product.id}>
              <A2Kartya
                product={product}
                countryCode={countryCode}
                t={vevoiT}
                eloAllat={vilagaTermeknek(product) === "sotet"}
              />
            </li>
          ))}
        </ul>
      ) : valtozat === "1b" ? (
        <ul
          className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4"
          data-testid="kapcsolat-racs-1b"
        >
          {products.map((product) => (
            <li key={product.id}>
              <KapcsolatKartya product={product} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid grid-cols-2 small:grid-cols-3 medium:grid-cols-4 gap-x-6 gap-y-8">
          {products.map((product) => (
            <li key={product.id}>
              <Product
                region={region}
                product={product}
                locale={localeOf(countryCode)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
