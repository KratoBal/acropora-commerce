import { kezdolapTartalom } from "@lib/data/kezdolap-tartalom"
import { szallitasiOsztalyValasz } from "@lib/data/product-shipping"
import {
  kategoriaOszlop,
  mostErkezett,
  veletlenValogatas,
} from "@lib/data/uj-kezdolap"
import { STORE_NAME } from "@lib/store"
import Beuszo from "@modules/common/components/beuszo"
import Blog from "@modules/uj-kezdolap/blog"
import Carousel from "@modules/uj-kezdolap/carousel"
import FrissABoltbol from "@modules/uj-kezdolap/friss-a-boltbol"
import KategoriaOszlop from "@modules/uj-kezdolap/kategoria-oszlop"
import MertEztNezted from "@modules/uj-kezdolap/mert-ezt-nezted"
import MostErkezett from "@modules/uj-kezdolap/most-erkezett"
import SzolgaltatasSav from "@modules/uj-kezdolap/szolgaltatas-sav"
import VasarlasiCel from "@modules/uj-kezdolap/vasarlasi-cel"
import YoutubeSor from "@modules/uj-kezdolap/youtube"

/*
 * THE HOMEPAGE'S OWN METADATA (title, description, Open Graph, canonical = the final `/{country}` address). Whether the preview is indexed is the
 * middleware's `X-Robots-Tag` header while the A v2 switch is off (lib/util/a2-kapcsolo.ts), not a meta tag here.
 */
export { generateMetadata } from "../../(kezdolap)/page"

/*
 * ISR, mint a kezdolap (a lap igeny szerint keszul, es gyorsitotarba kerul); a `generateStaticParams` nelkul a dinamikus szegmens minden keresre ujra renderelne.
 */
export const revalidate = 300

export async function generateStaticParams() {
  return []
}

/**
 * AZ A V2 NYITOOLDAL (card e9517f61; a mockup: `irany-A-v2`), 1. kor: kategoria-oszlop, szolgaltatas-sav, "Most erkezett", "Mert ezt nezted". A felso carousel (2. kor, az OS admin
 * kezdolap-carouselebol) a kategoria-oszlop jobb oldalan all; a Tudastar-blokk (a legfrissebb harom cikk) a sorok alatt; a YouTube-blokk (3. kor, amig nincs forrasa, rejtett) es a "Friss a boltbol" sor (Facebook-bejegyzesek, Luca) a sorok
 * koze es ala kerul. Nem indexelt utvonal, a `/` addig a regi kezdolap.
 */
export default async function UjKezdolap(props: {
  params: Promise<{ countryCode: string }>
}) {
  const { countryCode } = await props.params
  // all the page's product data starts together: a row that asked for its own while rendering would queue at the shop after the others
  const [sorok, tartalom, valogatas, erkezett, szallitas] = await Promise.all([
    kategoriaOszlop(countryCode),
    kezdolapTartalom(),
    veletlenValogatas(countryCode),
    mostErkezett(countryCode),
    szallitasiOsztalyValasz("NORMAL"),
  ])
  // CSAK az OS-ben szerkesztett diak: a kezdoertek-diak (minta) soha nem kerul erre a lapra
  const diak = tartalom?.slides ?? []

  return (
    <div
      className="bg-tk-bg font-text text-body text-tk-ink"
      data-testid="uj-kezdolap"
    >
      {/* A LAP EGYETLEN h1-e (K19 atvizsgalas: a nyitooldalon nem volt; a #1099 a REGI kezdolapba tette, de a `/hu` az A v2 kapcsolo miatt ERRE az utvonalra megy): a bolt neve, rajzolatlanul. */}
      <h1 className="sr-only">{STORE_NAME}</h1>
      <section className="mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-4 px-4 pt-4 small:grid-cols-[240px_1fr] small:px-16">
        <KategoriaOszlop sorok={sorok} countryCode={countryCode} />
        <Carousel diak={diak} />
      </section>
      <Beuszo>
        <SzolgaltatasSav
          countryCode={countryCode}
          modok={szallitas?.kinaltModok}
        />
      </Beuszo>
      <Beuszo>
        <MostErkezett countryCode={countryCode} termekek={erkezett} />
      </Beuszo>
      <Beuszo>
        <MertEztNezted countryCode={countryCode} valogatas={valogatas} />
      </Beuszo>
      <Beuszo>
        <VasarlasiCel countryCode={countryCode} />
      </Beuszo>
      <Beuszo>
        <Blog countryCode={countryCode} />
      </Beuszo>
      <Beuszo>
        <YoutubeSor countryCode={countryCode} />
      </Beuszo>
      <Beuszo>
        <FrissABoltbol countryCode={countryCode} tartalom={tartalom} />
      </Beuszo>
    </div>
  )
}
