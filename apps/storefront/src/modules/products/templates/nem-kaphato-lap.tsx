import { CEG } from "@lib/ceg"
import { listCategories } from "@lib/data/categories"
import { listProducts } from "@lib/data/products"
import type { NemKaphatoTermek } from "@lib/data/nem-kaphato"
import { getRegion } from "@lib/data/regions"
import { translator } from "@lib/i18n/dictionary"
import { localeOf } from "@lib/i18n/locale"
import { vevoiForditas } from "@lib/i18n/vevoi-forditas"
import { a2Aktiv } from "@lib/util/a2-kapcsolo"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { LINK } from "@modules/common/megjelenes"
import { vilagaTermeknek } from "@modules/products/components/lap-vaz/vilag-valto"
import Product from "@modules/products/components/product-preview"
import { kertSorrendben } from "@modules/products/components/related-products/gondozott-kapcsolatok"
import A2Kartya from "@modules/products/components/related-products/a2-kartya"
import { HttpTypes } from "@medusajs/types"

/**
 * A NEM KAPHATO (KIFUTOTT) TERMEK LAPJA (V4.2, kartya 9d0523fa).
 *
 * A 404 helyett all, ha a hatter a handle-re kifutott termeket ad
 * (`/store/nem-kaphato/:handle`). Korall szovegei (v-feluleti-szovegek.md),
 * acrobot dontesevel (42186): a UNAS-ban kezzel megadott hasonlo kapcsolat
 * "Ezeket talaltuk helyette", a gepi kategoria+marka jelolt KULON szakasz, mert
 * azt senki nem hagyta jova helyettesitokent; ha nincs kezzel megadott
 * kapcsolat, a "nem talalunk kozvetlen helyettesitot" mondat all.
 *
 * Megvenni itt nem lehet: a lap nem ad kosar-gombot, es a termek nincs a
 * kirakat csatornajan. A ket lista csak megveheto termeket hordoz (a hatter
 * szuri), es a kartyak a mai termeklista-uton jonnek (ar, kep).
 */
/** A kategoria-tartalek hatara: ennyi termeket mutat a lap, ha nincs sem kezi, sem gepi jelolt. */
export const KATEGORIA_TARTALEK_DB = 4

export default async function NemKaphatoLap({
  adat,
  countryCode,
}: {
  adat: NemKaphatoTermek
  countryCode: string
}) {
  const locale = localeOf(countryCode)
  const t = translator(locale)
  const region = await getRegion(countryCode)
  const azonositok = [...adat.helyette, ...adat.hasonlo]
  const termekek: HttpTypes.StoreProduct[] =
    region && azonositok.length
      ? await listProducts({
          countryCode,
          queryParams: { id: azonositok, limit: azonositok.length },
        }).then(({ response }) => response.products)
      : []
  const helyette = kertSorrendben(termekek, adat.helyette)
  const hasonlo = kertSorrendben(termekek, adat.hasonlo)
  const kategoria = adat.termek.kategoria
  const a2 = a2Aktiv(process.env)
  const tartalekKell = Boolean(
    region && kategoria && !helyette.length && !hasonlo.length,
  )
  /*
    ELO ALLATNAL NINCS KATEGORIA-TARTALEK (Picasso 73117, acrobot 73116): a kirakaton nincs szukebb kategoria a gyokernel (a "Korallok" egyetlen gyereke a WYSIWYG), ezert egy lagy korall melle a legigenyesebb SPS-t is
    javasolnank, "hasonlonak" nevezve. Az eloallat-fa (Korallok, Halak, Gerinctelenek alatt) a termekeknel ugyanaz a szabaly, amit a lap vilag-valtoja hasznal. Ott a lap a mondatot, a kategoria-linket, a keresot es
    egy "Kerdezz tolunk" sort ad; a nem elo termeknel (viztechnika, foszfatmegkoto) a tartalek marad.
  */
  /*
    HIBANAL A SZABALY SZERINT JARUNK (barracuda 73136, mint a fail-closed feloldok): ha a kategoriafa lekerese elbukik, nem tudjuk eldonteni, hogy a termek elo allat-e, ezert a tartalek NEM fut (a lap a mondatot, a linkeket, a
    keresot es a "Kerdezz tolunk" sort adja). A fordituott irany (hibanal "nem elo allat") csendben a legigenyesebb allatot javasolna "hasonlonak"; a hianyzo ajanlat csak egy kenyelmi sor.
  */
  const katalogus =
    tartalekKell && kategoria
      ? await listCategories({
          fields: "id,name,handle,parent_category_id,mpath",
        }).catch(() => null)
      : null
  const eloAllat =
    katalogus && kategoria
      ? vilagaTermeknek({ categories: [kategoria] } as never, katalogus) ===
        "sotet"
      : false
  const tartalekFut = Boolean(
    tartalekKell && kategoria && katalogus && !eloAllat,
  )
  // a "Kerdezz tolunk" sor mindket esetben igaz: elo allatnal, es ha nem tudjuk eldonteni
  const kerdezz = Boolean(tartalekKell && kategoria && (!katalogus || eloAllat))
  /*
    A KATEGORIA-TARTALEK (acrobot 73054): ha sem kezzel megadott helyettesito, sem gepi (kategoria + marka) jelolt nincs, a vevo ne zsakutcaban alljon: a termek sajat kategoriajabol
    mutatunk legfeljebb negyet (a mai termeklista-uton: csak megveheto, arral es keppel). Kategoria nelkul nincs honnan, ott marad a mondat es a kereso.
  */
  const kategoriabol: HttpTypes.StoreProduct[] =
    tartalekFut && kategoria
      ? await listProducts({
          countryCode,
          // EGGYEL TOBBET KERUNK: ha a lista a termeket magat is visszaadja, a kiszuresevel is negy marad
          queryParams: {
            category_id: [kategoria.id],
            limit: KATEGORIA_TARTALEK_DB + 1,
          },
        })
          .then(({ response }) =>
            response.products
              .filter((p) => p.id !== adat.termek.id)
              .slice(0, KATEGORIA_TARTALEK_DB),
          )
          // a tartalek hibaja nem dontheti el a lapot: a mondat es a kereso marad
          .catch(() => [])
      : []

  /*
    A v2 (Picasso 73094): EGY OSZLOP a fejlec es a lablec szelessegeben (1440 px, 64 px margo: nem 56), a KOZOS kartya (a termeklap kapcsolodo soraiaval egy; a "Kosarba" gomb nelkul: a vevo meg dont, a kartya a
    termeklapra linkel), a KOZOS link (tinta, alahuzas), a szerepek (h1, h2, torzs). A kapcsolo nelkul a lap a regi.
  */
  const tv = a2 ? await vevoiForditas(locale) : null
  const k = a2
    ? {
        hatter: "bg-tk-bg font-text text-body text-tk-ink",
        oszlop:
          "mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-4 pb-16 pt-6 lg:px-16",
        cim: "text-h1 text-tk-ink",
        bevezeto: "text-body text-tk-muted",
        linkek: "flex flex-wrap gap-x-6 gap-y-2 text-body",
        link: LINK,
        mondat: "text-body text-tk-ink",
        h2: "mb-4 text-h2 text-tk-ink",
        racs: "grid grid-cols-2 gap-4 lg:grid-cols-4",
      }
    : {
        hatter: "bg-acr-shell font-acr-sans",
        oszlop:
          "mx-auto flex max-w-[1440px] flex-col gap-8 px-4 pb-16 pt-[18px] small:px-[56px] small:pt-[34px]",
        cim: "text-[26px] font-semibold leading-[34px] text-acr-ink small:text-[38px] small:leading-[50px]",
        bevezeto: "text-[15px] leading-[22px] text-acr-slate",
        linkek: "flex flex-wrap gap-x-6 gap-y-2 text-[14px] leading-[20px]",
        link: "text-acr-heritage underline",
        mondat: "text-base-regular text-gray-600",
        h2: "mb-6 text-xl-semi text-ui-fg-base",
        racs: "grid grid-cols-2 gap-x-6 gap-y-8 small:grid-cols-3 medium:grid-cols-4",
      }

  const racs = (lista: HttpTypes.StoreProduct[]) => (
    <ul className={k.racs}>
      {lista.map((p) => (
        <li key={p.id}>
          {a2 && tv ? (
            <A2Kartya
              product={p}
              countryCode={countryCode}
              t={tv}
              gyorsKosar={false}
            />
          ) : region ? (
            <Product region={region} product={p} locale={locale} />
          ) : null}
        </li>
      ))}
    </ul>
  )

  return (
    <div className={k.hatter} data-testid="nem-kaphato-lap">
      <div className={k.oszlop}>
        <div className="flex flex-col gap-3">
          <h1 className={k.cim} data-testid="nem-kaphato-cim">
            {t("discontinued.title")}
          </h1>
          <p className={k.bevezeto}>
            {t("discontinued.intro", { name: adat.termek.title })}
          </p>
          <div className={k.linkek}>
            {kategoria ? (
              <LocalizedClientLink
                href={`/categories/${kategoria.handle}`}
                className={k.link}
                data-testid="nem-kaphato-kategoria"
              >
                {t("discontinued.backToCategory", { name: kategoria.name })}
              </LocalizedClientLink>
            ) : null}
            <LocalizedClientLink
              href="/store"
              className={k.link}
              data-testid="nem-kaphato-kereses"
            >
              {t("discontinued.search")}
            </LocalizedClientLink>
          </div>
        </div>

        {helyette.length ? (
          <section
            aria-labelledby="nem-kaphato-helyette"
            data-testid="nem-kaphato-helyette"
          >
            <h2 id="nem-kaphato-helyette" className={k.h2}>
              {t("discontinued.replacementsTitle")}
            </h2>
            {racs(helyette)}
          </section>
        ) : (
          <p className={k.mondat} data-testid="nem-kaphato-nincs">
            {t("discontinued.none")}
          </p>
        )}

        {hasonlo.length ? (
          <section
            aria-labelledby="nem-kaphato-hasonlo"
            data-testid="nem-kaphato-hasonlo"
          >
            <h2 id="nem-kaphato-hasonlo" className={k.h2}>
              {t("discontinued.similarTitle")}
            </h2>
            {racs(hasonlo)}
          </section>
        ) : null}

        {kategoriabol.length ? (
          <section
            aria-labelledby="nem-kaphato-kategoriabol"
            data-testid="nem-kaphato-kategoriabol"
          >
            <h2 id="nem-kaphato-kategoriabol" className={k.h2}>
              {kategoria
                ? t("discontinued.similarFromCategory", {
                    name: kategoria.name,
                  })
                : t("discontinued.similarTitle")}
            </h2>
            {racs(kategoriabol)}
          </section>
        ) : null}

        {kerdezz ? (
          // eloallatnal a tartalek nem fut: a vevo kerdezhet, a telefonszam a lablec forrasabol (`CEG`)
          <p className={k.mondat} data-testid="nem-kaphato-kerdezz">
            {t("discontinued.askUs")}{" "}
            <a
              href={`tel:${CEG.telefon.replace(/[^+\d]/g, "")}`}
              className={k.link}
            >
              {CEG.telefon}
            </a>
          </p>
        ) : null}
      </div>
    </div>
  )
}
