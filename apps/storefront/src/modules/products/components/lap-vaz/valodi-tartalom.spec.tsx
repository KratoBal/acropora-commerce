import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CEG_NYITVA } from "@lib/ceg"
import { ELO_ALLAT_FIGYELMEZTETES } from "@lib/util/tartasi-adat"

import LapVaz, { MUSZAKI_LAP_SZAKASZAI } from "./index"
import {
  besorolasLanc,
  Foto,
  legmelyebbKategoria,
  TELEFON_HIVAS,
  TELEFON_MEGJELENITVE,
  vazTartalom,
} from "./valodi-tartalom"
import { VasarlasProvider } from "../vasarlas/allapot"
import { LEPTETO_GOMB_MERET, LEPTETO_MEZO_MERET } from "../vasarlas/dobozok"

/**
 * A KERET HIVASAIT CSEREJUK KI, NEM A MERT KODOT -- ugyanaz a ket hamis, mint a
 * `product-actions.component.spec.tsx`-ben, es ugyanabbol az okbol: a
 * `VasarlasProvider` utvonalat olvas es kosarba tesz, es egyik sem az, amit itt
 * merunk. A negy doboz, a `vazTartalom` es a vaz VALODI marad.
 */
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/termek/amtra-tds-ec-digitalis-tds-mero",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() }),
}))

vi.mock("@lib/data/cart", () => ({
  addToCart: vi.fn(async () => undefined),
}))
vi.mock("@lib/data/kosar-foglalas", () => ({
  termekFoglalas: async () => null,
  kosarFoglalasai: async () => null,
}))

afterEach(cleanup)

/**
 * A FIXTURA A STAGE VALODI ALAKJAT KOVETI, nem kitalalt mezoket: a metaadat négy
 * kulcsa, a kategoriak SZULO-HIVATKOZASSAL, egy valtozat "Kivitel" opcioval.
 *
 * A kategoriak MINDKET mezot viselik (`mpath` ES `parent_category_id`), mert az
 * elo API is mindkettot visszaadja -- merve 2026-09-07, `fields=*categories`.
 * A kod ma a `parent_category_id` mezot olvassa (a tipus csak azt ismeri); az
 * `mpath` azert marad itt, mert a fixtura a VALASZ alakjat koveti, nem azt,
 * hogy eppen melyik mezot hasznaljuk.
 */
const TERMEK = {
  id: "prod_1",
  title: "Amtra TDS/EC digitális TDS mérő",
  handle: "amtra-tds-ec-digitalis-tds-mero",
  thumbnail: "https://pelda.hu/kep.jpg",
  images: [{ id: "img_1", url: "https://pelda.hu/kep.jpg" }],
  description: "<p>Az <strong>Amtra</strong> mérő</p>",
  metadata: {
    unas_unit: "db",
    unas_product_url: "https://regi.hu/termek",
    unas_short_description: "rövid",
    unas_minimum_order_quantity: "1",
  },
  categories: [
    { id: "c1", name: "Termékek", mpath: "c1", parent_category_id: null },
    {
      id: "c2",
      name: "Tesztek, mérés, vezérlés",
      mpath: "c1.c2",
      parent_category_id: "c1",
    },
    {
      id: "c3",
      name: "TDS mérők",
      mpath: "c1.c2.c3",
      parent_category_id: "c2",
    },
  ],
  variants: [{ id: "v1", sku: "8023222196186", options: [] }],
  options: [
    { id: "o1", title: "Kivitel", values: [{ id: "ov1", value: "Alap" }] },
  ],
} as never

/** A TERMEK valtozata, nem megveheto alakban: kezelt keszlet, nulla darab, utanrendeles nelkul (a hatter itt a bolti atvetelt sem engedi). */
const ELFOGYOTT_VALTOZAT = {
  id: "v1",
  sku: "8023222196186",
  options: [],
  manage_inventory: true,
  allow_backorder: false,
  inventory_quantity: 0,
}
const ELFOGYOTT = {
  ...(TERMEK as object),
  variants: [ELFOGYOTT_VALTOZAT],
} as never

/**
 * A TELJES KATEGORIA-LISTA, AHOGY A LAP MEGKAPJA.
 *
 * A neveken RAJTA VAN a szulo neve (`TDS mérők - Tesztek, mérés, vezérlés`),
 * mert a bolt igy adja: 2026-09-09-en a mega-menu 92 gyermek-nevebol 92 kovette
 * ezt a mintat. A rovid alakot a megjelenites szamolja, nem az adat hordozza.
 */
/**
 * KET ERTEKES OPCIO-CSOPORT -- ES EZ A FIXTURA A MAI ADATBAN NEM LETEZIK.
 *
 * A stage katalogus mind az 1492 termeke egy csoportos ES egy ertekes (merve
 * 2026-09-10, nulla kivetel). Ezert a "egy ertekkel nincs valaszto" allitas a
 * VALODI adaton nem tud elbukni: minden lap olyan.
 *
 * Enelkul a fixtura nelkul tehat egy HALOTT allitast irnank -- olyat, ami akkor
 * is zold marad, ha a valaszto SOHA nem jelenik meg. A ket ertekes eset az,
 * ami a kettot szetvalasztja.
 *
 * A csoport neve SZANDEKOSAN nem "Kivitel": a cimke az opcio-csoport sajat
 * nevebol jon, es egy "Kivitel" nevu fixturan ez nem latszana.
 */
/**
 * VILAGOS VILAGU EGYEDI DARAB -- ES EZ A FIXTURA A MAI ADATBAN NEM LETEZIK.
 *
 * A stage katalogus harom `unique_piece` termeke MIND Acropora korall, tehat
 * mind SOTET vilagu (merve 2026-09-10, 1492 termek vegiglapozva). A vilagos
 * vilagu egyedi darab tehat ma NULLA lapot erint.
 *
 * Ettol meg kell a fixtura: a jelveny es az igeret eddig KIZAROLAG a sotet
 * vilag galeriajaban allt, es egy vilagos vilagu egyedi darab CSENDBEN
 * elvesztette volna mind a kettot -- nem hibazik semmi, egyszeruen nincs ott.
 * Egy kezi ellenorzes ezt soha nem talalna meg.
 */
const TERMEK_VILAGOS_EGYEDI = {
  ...(TERMEK as object),
  metadata: {
    ...(TERMEK as { metadata: Record<string, unknown> }).metadata,
    unique_piece: "true",
  },
} as never

const TERMEK_KET_OPCIOS = {
  ...(TERMEK as object),
  variants: [
    { id: "v1", sku: "8023222196186", options: [] },
    { id: "v2", sku: "8023222196187", options: [] },
  ],
  options: [
    {
      id: "o1",
      title: "Méret",
      values: [
        { id: "ov1", value: "160 W" },
        { id: "ov2", value: "240 W" },
      ],
    },
  ],
} as never

const KATEGORIAK = [
  { id: "c1", name: "Termékek", parent_category_id: null },
  {
    id: "c2",
    name: "Tesztek, mérés, vezérlés - Termékek",
    parent_category_id: "c1",
  },
  {
    id: "c3",
    name: "TDS mérők - Tesztek, mérés, vezérlés",
    parent_category_id: "c2",
  },
]

/**
 * A TERMEK ABBAN AZ ALAKBAN, AHOGY A BOLT TENYLEG ADJA: CSAK A LEVEL.
 *
 * === MIERT KELL EZ A MASODIK FIXTURA, ES MIERT NEM A REGI JAVITASA ===
 *
 * A `TERMEK` fixtura `categories` mezoje a TELJES lancot tartalmazza, a
 * gyokerrel egyutt. A bolt NEM igy valaszol: a termekhez rendelt (level)
 * kategoriakat adja vissza, az oseiket nem.
 *
 * EZ A KULONBSEG REJTETTE EL A HIBAT. A regi `besorolasLanc` a termek sajat
 * mezojeben keresett szulo nelkuli elemet, a fixturaban ott is volt, tehat a
 * teszt ZOLD volt -- kozben elesben TIZENHAROM megmert termeklapbol NULLA-n
 * jelent meg a sor. A dupla TOBBET adott, mint a valosag, es epp azt a mezot,
 * amin az egesz mulott.
 *
 * A REGI FIXTURA MARAD, ES EZT KI KELL MONDANI: rajta all a fajl tobbi
 * allitasa, es az atallitasuk kulon tetel. Vagyis a fajlban MOST KETFELE
 * vilagkep all egyszerre -- ez tudatos, nem feledekenyseg, es addig igy marad,
 * amig a tobbi allitas at nem kerul a bolti alakra.
 */
const TERMEK_BOLTI_ALAK = {
  ...(TERMEK as object),
  categories: [
    {
      id: "c3",
      name: "TDS mérők - Tesztek, mérés, vezérlés",
      parent_category_id: "c2",
    },
  ],
} as never

/**
 * TÁBLÁZATOS LEÍRÁS: a katalógusban 189 terméknél a műszaki adatok a leírásba
 * ágyazott táblázatokban állnak. A fül-komponens EZEKET emeli ki külön fülre.
 */
const TABLAZATOS = {
  ...(TERMEK as object),
  description:
    "<p>Bevezető szöveg</p><table><tr><td>Teljesítmény</td><td>160 W</td></tr></table>",
} as never

/**
 * UGYANAZ A TERMEK, GONDOZOTT KAPCSOLATTAL. A `hasonlo` doboz ket allapota
 * KET KULONBOZO BEMENETEN mérheto, nem ugyanazon: a doboz csak akkor teli, ha
 * a termek metaadataban all azonosito.
 */
const TERMEK_KAPCSOLATTAL = {
  ...(TERMEK as object),
  metadata: {
    ...(TERMEK as { metadata: Record<string, string> }).metadata,
    unas_similar_ids: "prod_2,prod_3",
  },
} as never

/**
 * ES KET TOVABBI BEMENET, MERT A KET DOBOZ FUGGETLENSEGET CSAK KULON-KULON
 * BEMENETEN LEHET MERNI.
 *
 * Egy olyan termek, amin MINDKET lista all, NEM merne semmit: ott mind a ket
 * doboz megtelne akkor is, ha a ket slot ugyanarra a kulcsra nez. A kulonbseg
 * csak ott latszik, ahol az EGYIK lista all es a masik nem.
 */
const TERMEK_CSAK_KIEGESZITOVEL = {
  ...(TERMEK as object),
  metadata: {
    ...(TERMEK as { metadata: Record<string, string> }).metadata,
    unas_accessory_ids: "prod_7,prod_8",
  },
} as never

describe("a váz valódi tartalma", () => {
  /**
   * A FÜL-SÁV MEGJELENIK, HA A LEÍRÁSBAN TÁBLÁZAT ÁLL.
   *
   * Ezt az állítást a kalibráció kényszerítette ki. Az előző, viselkedés-alapú
   * állításom ("a leírás jelölőként jelenik meg a fülek dobozában") NEM tudta
   * megkülönböztetni a fül-komponenst a saját leírás-blokkomtól: mindkettő
   * jelölőként rendereli a szöveget. Vagyis nem védte azt, amiért felvettem.
   *
   * Ez viszont a LÁTHATÓ KÖVETKEZMÉNYRE szól: táblázatos leírásnál két fül
   * keletkezik (Leírás és Műszaki adatok), és a saját blokkom ilyet nem ad.
   * Ha valaki a #50 munkáját visszacseréli, ez pirosra vált.
   */
  it("táblázatos leírásnál fül-sáv jelenik meg", () => {
    render(<LapVaz tartalom={vazTartalom(TABLAZATOS)} />)

    const fulek = document.querySelector('[data-vaz-szakasz="fulek"]')
    const gombok = fulek?.querySelectorAll('[role="tab"]') ?? []

    expect(gombok.length).toBe(2)

    /*
      AZ ASZTALI FELIRATOT OLVASSUK KI NEVESITVE, NEM A PUSZTA `textContent`-et.

      2026-09-09 ota az adat-ful KET feliratot hordoz: a rovidet telefonra
      (`lg:hidden`) es a teljeset asztalira (`hidden lg:inline`). A
      `textContent` MIND A KETTOT visszaadja egymas utan
      ("AdatokMűszaki adatok") -- a jsdom nem szamol stilust.

      Ez az allitas ezert PIROSRA MENT, amikor a kod JOBB LETT. Nem a vart
      erteket igazitottam a konkatenacióhoz (az a gyengebb mérés lenne),
      hanem a merohelyet emeltem: a nevesitett asztali cimket olvassa.
    */
    const asztaliCimke = (e: Element) =>
      (
        e.querySelector(".lg\\:inline")?.textContent ??
        e.textContent ??
        ""
      ).trim()

    const feliratok = Array.from(gombok).map(asztaliCimke)
    expect(feliratok).toContain("Leírás")
    expect(feliratok).toContain("Műszaki adatok")
  })

  /**
   * ES A FELIRAT PONTOSAN EGYSZER ALL A LAPON -- EZ A DUPLIKACIO ORZOJE.
   *
   * A vaz szakasz-listajaban 2026-09-09-ig ott allt egy `muszaki-adatok`
   * doboz is, "Műszaki adatok" cimmel es egy helykitolto szoveggel. A ful-sav
   * ugyanezt a feliratot hordozza, valodi tartalommal -- vagyis tablazatos
   * leirasnal a felirat KETSZER jelent meg a lapon. Merve a kitelepitett
   * lapon: y = 1074 a ful gombja, y = 2250 a helykitolto.
   *
   * MIERT NEM ELEG A LISTA-ALLITAS. A "tizenharom doboz sorrendben" allitas a
   * KULCSOKAT sorolja, tehat egy MASIK kulcsu doboz ugyanezzel a CIMMEL
   * atmenne rajta. Ez az allitas a lathato kovetkezmenyre mer: hanyszor all a
   * felirat a lapon.
   *
   * A `TABLAZATOS` fixtura kell hozza, mert cimke nelkul a ful-sav sem
   * keletkezik -- egy tablazat nelkuli leirasnal a szam nulla lenne, es a
   * "pontosan egy" allitas hamis okbol bukna el.
   */
  it("a Műszaki adatok felirat pontosan egyszer áll a lapon", () => {
    render(<LapVaz tartalom={vazTartalom(TABLAZATOS)} />)

    const talalatok = Array.from(document.querySelectorAll("*")).filter(
      (e) => e.children.length === 0 && e.textContent === "Műszaki adatok",
    )

    expect(talalatok).toHaveLength(1)
  })

  /**
   * A HALMAZBAN NEM MINDIG JON VISSZA A TELJES OS-LANC.
   *
   * Merve az elo API-n (2026-09-07): az egyik termek HAT kategoriat kapott (a
   * gyokerrel es a kozbulsokkel egyutt), egy masik CSAK EGYET -- azt, amihez
   * hozza van rendelve, harom szintu `mpath`-tal, es a szuloje NINCS a
   * halmazban.
   *
   * A level-kereses erre a masodik alakra is helyes valaszt kell adjon.
   * Enelkul az allitasaink csak a "teljes lanc" esetet mernek, es a
   * gyakoribbat nem.
   */
  it("egyetlen, hozzárendelt kategóriánál azt adja, a szülője nélkül is", () => {
    const termek = {
      ...(TERMEK as object),
      categories: [
        {
          id: "c9",
          name: "Hanna fotométerek",
          mpath: "c1.c7.c9",
          parent_category_id: "c7",
        },
      ],
    } as never

    expect(legmelyebbKategoria(termek)).toBe("Hanna fotométerek")
  })

  /**
   * ES A SORREND NEM SZAMIT. A valasz sorrendje nem szerzodes; ha a level-
   * kereses helyett barmikor "az elso elem" allna a kodban, ez pirosodik ki.
   */
  it("fordított sorrendben is a levelet választja, nem az elsőt", () => {
    const termek = {
      ...(TERMEK as object),
      categories: [
        { id: "c1", name: "Termékek", mpath: "c1", parent_category_id: null },
        {
          id: "c3",
          name: "TDS mérők",
          mpath: "c1.c2.c3",
          parent_category_id: "c2",
        },
        {
          id: "c2",
          name: "Tesztek, mérés, vezérlés",
          mpath: "c1.c2",
          parent_category_id: "c1",
        },
      ],
    } as never

    expect(legmelyebbKategoria(termek)).toBe("TDS mérők")
  })

  it("a legmélyebb kategóriát választja, nem a gyökeret", () => {
    expect(legmelyebbKategoria(TERMEK)).toBe("TDS mérők")
  })

  /**
   * A BESOROLAS MOSTANTOL LANC, NEM EGY NEV.
   *
   * Ez az allitas eddig a `getByText("TDS mérők")` alakot hasznalta, vagyis a
   * legmelyebb kategoriat ONALLO szovegkent kereste -- es JOGGAL bukott el,
   * amikor a sor a lancot mutatja. A tervlapon a cim folott
   * `WYSIWYG · SPS · ACROPORIDAE` all, tehat lanc, nem egy nev.
   *
   * A GYOKER KIMARAD: a terven a sor a masodik szinttel kezdodik, es a gyoker
   * amugy is a morzsamenuben all.
   */
  /**
   * A CIMSOR: BESOROLAS, EYEBROW ES NEV -- ES A CIKKSZAM A CIM FOLOTT ALL.
   *
   * === EZ AZ ALLITAS KORABBAN NEM TUDOTT ELBUKNI ===
   *
   * Itt egy sor allt: `expect(queryByTestId("vaz-cikkszam")).toBeNull()`. Azt az
   * azonositot SEMMILYEN komponens nem rendereli -- egyetlen elofordulasa maga ez
   * az allitas volt. Ures halmazra szolt, tehat zold maradt volna akkor is, ha a
   * cikkszam megjelenik a cimsorban MAS azonositoval.
   *
   * A szandeka helyes volt es le is volt irva ("a cikkszam nincs a cim ALATT"), de
   * a merese nem letezo elemre mutatott. (nautilus talalta, acrobot kerte a
   * javitasat ugyanabba a PR-be, 2026-09-10.)
   *
   * === ES A SZANDEK AZOTA VILAGONKENT MAS ===
   *
   * A #274 dontese (a cikkszam a morzsamenu vegen all) a SOTET lapra szol. A terv
   * 1b lapjan a cikkszam a cim FOLOTT all, eyebrow alakban -- ezert itt, vilagos
   * vilagu termeknel, MEGVAN, es a parja (sotet lapon NINCS) kulon allitasban all
   * kozvetlenul alatta.
   *
   * A TAGADAS MELLE POZITIV KONTROLL KELL: a nev es a besorolas ITT VAN. Egy
   * puszta "nincs X" allitast egy URES cimsor is kielegitene.
   */
  /*
    A 192:57 SZERINT (P2, 2026-09-29) a vilagos lap cim feletti sora EGY:
    "MÁRKA · LEVÉLKATEGÓRIA" (193:68). A korabbi terv ket sora (cikkszam,
    teljes lanc) kikerult; a cikkszam a vasarlasi kartyan marad, es az
    eyebrow `data-cikkszam` attributuma is hordozza.
  */
  it("világos lapon a cím fölött egy sor: márka · levélkategória", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          {
            ...(TERMEK_BOLTI_ALAK as object),
            collection: { title: "Amtra" },
          } as never,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KATEGORIAK,
        )}
      />,
    )

    expect(screen.getByTestId("vaz-termek-nev").textContent).toContain("Amtra")
    const eyebrow = screen.getByTestId("vaz-eyebrow")
    expect(screen.getByTestId("vaz-eyebrow-asztali").textContent).toBe(
      "Amtra · TDS mérők",
    )
    // Mobilon a 196:15 szerint marka · cikkszam, rez szinnel.
    const mobil = screen.getByTestId("vaz-eyebrow-mobil")
    expect(mobil.textContent).toBe("Amtra · 8023222196186")
    expect(mobil.className).toContain("text-acr-heritage")
    expect(mobil.className).toContain("lg:hidden")
    expect(eyebrow.getAttribute("data-cikkszam")).toBe("8023222196186")
    expect(eyebrow.textContent).not.toContain("Cikkszám")
    expect(screen.queryByTestId("vaz-besorolas")).toBeNull()
  })

  it("márka nélkül a felülcím csak a levélkategória", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK_BOLTI_ALAK,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KATEGORIAK,
        )}
      />,
    )
    expect(screen.getByTestId("vaz-eyebrow-asztali").textContent).toBe(
      "TDS mérők",
    )
    expect(screen.getByTestId("vaz-eyebrow-mobil").textContent).toBe(
      "8023222196186",
    )
  })

  /*
    A SOTET LAP A BESOROLAS-LANCOT TARTJA, NEM KAPJA A 192:57 FELULCIMET
    (P2, 2026-09-29). A lenti "nincs eyebrow" allitas fixturaja csak egy
    gyokeret visel, ott se lanc, se felulcim nem all -- tehat nem latja, ha
    a sotet lap is az uj sort kapja. Ez a fixtura ket szint mely.
  */
  it("sötét lapon a besorolás lánca áll, nem a világos felülcím", () => {
    const KORALL_LANC = [
      { id: "k1", name: "Korallok", mpath: "k1", parent_category_id: null },
      {
        id: "k2",
        name: "SPS - Korallok",
        mpath: "k1.k2",
        parent_category_id: "k1",
      },
    ]
    render(
      <LapVaz
        tartalom={vazTartalom(
          {
            ...(TERMEK as object),
            categories: KORALL_LANC,
            collection: { title: "Acropora" },
          } as never,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KORALL_LANC as never,
        )}
      />,
    )
    expect(screen.getByTestId("vaz-besorolas").textContent).toContain("SPS")
    expect(screen.queryByTestId("vaz-eyebrow")).toBeNull()
  })

  it("a világos termék leírása az 1b fül-sávot kapja, az élő állaté a régi alakot", () => {
    const LEIRAS = "<p>Egy mondatnyi leírás.</p>"
    const { unmount } = render(
      <LapVaz
        tartalom={vazTartalom(
          { ...(TERMEK as object), description: LEIRAS } as never,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KATEGORIAK,
        )}
      />,
    )
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Leírás",
    ])
    unmount()

    const KORALL = [
      { id: "k1", name: "Korallok", mpath: "k1", parent_category_id: null },
    ]
    render(
      <LapVaz
        vilag="sotet"
        tartalom={vazTartalom(
          {
            ...(TERMEK as object),
            description: LEIRAS,
            categories: KORALL,
          } as never,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KORALL as never,
        )}
      />,
    )
    expect(screen.queryAllByRole("tab")).toHaveLength(0)
    expect(screen.getByTestId("product-description")).toBeTruthy()
  })

  /**
   * A PAR MASIK FELE: SOTET VILAGBAN NINCS EYEBROW.
   *
   * Enelkul a fenti allitas egy olyan megvalositason is zold lenne, ami MINDEN
   * lapra kiteszi a cikkszamot a cim fole -- es akkor a sotet lapon KETSZER
   * allna (a morzsamenu vege ott a cikkszam marad).
   *
   * A fixtura kizarolag a KATEGORIAKBAN ter el a fentitol: ugyanaz a termek,
   * ugyanaz a cikkszam. Igy amit mer, az a VILAG, nem az adat hianya.
   */
  it("sötét világban nincs cikkszám-eyebrow a cím fölött", () => {
    const KORALL_KATEGORIAK = [
      { id: "k1", name: "Korallok", mpath: "k1", parent_category_id: null },
    ]
    const KORALL_TERMEK = {
      ...(TERMEK as object),
      categories: KORALL_KATEGORIAK,
    } as never

    render(
      <LapVaz
        tartalom={vazTartalom(
          KORALL_TERMEK,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KORALL_KATEGORIAK as never,
        )}
      />,
    )

    expect(screen.getByTestId("vaz-termek-nev").textContent).toContain("Amtra")
    expect(screen.queryByTestId("vaz-eyebrow")).toBeNull()
  })

  /**
   * ES A LANC A BOLTI ALAKON EPUL FEL -- EZ AZ ALLITAS FOGTA VOLNA MEG A HIBAT.
   *
   * A fenti sor a kirajzolast meri, ez a BEMENET alakjat: a termek csak a
   * LEVELET hozza, az oseit a katalogus adja. A regi valtozat itt ures listat
   * adott volna, mert szulo nelkuli elemet keresett a termek sajat mezojeben.
   */
  it("a lánc a bolti alakon is felépül, ahol csak a levél jön a termékkel", () => {
    expect(besorolasLanc(TERMEK_BOLTI_ALAK, KATEGORIAK)).toEqual([
      "Tesztek, mérés, vezérlés",
      "TDS mérők",
    ])
  })

  /**
   * A ROVIDITES CSAK PONTOS EGYEZESRE MEGY, ES EZ NEM ELMELETI KIKOTES.
   *
   * Ha a nevadas egyszer megvaltozik, a fuggveny NE rosszul rovidits, hanem NE
   * rovidits. Itt a szulo neve `Tesztek, mérés, vezérlés`, a gyerek utotagja
   * viszont MAS (`Valami más`) -- a nev teljes egeszeben all a lancban.
   */
  it("nem rövidít, ha az utótag NEM a szülő neve", () => {
    const masUtotag = [
      { id: "c1", name: "Termékek", parent_category_id: null },
      {
        id: "c2",
        name: "Tesztek, mérés, vezérlés - Termékek",
        parent_category_id: "c1",
      },
      {
        id: "c3",
        name: "TDS mérők - Valami más",
        parent_category_id: "c2",
      },
    ]

    expect(besorolasLanc(TERMEK_BOLTI_ALAK, masUtotag)).toEqual([
      "Tesztek, mérés, vezérlés",
      "TDS mérők - Valami más",
    ])
  })

  /**
   * ES A TISZTA FUGGVENY KULON, MERT A KIRAJZOLAS NEM MINDIG ELERHETO: egy
   * kategoria nelkuli termeknel a sor MEG SEM JELENIK, es akkor a fenti
   * allitas `getByTestId` hivasa hasal el, nem az allitas mond valamit.
   */
  /**
   * A CIM MERETE A TERVBOL JON, ES AZ ALLITAS A KIRAJZOLT OSZTALYRA MER.
   *
   * === MIERT A KIRAJZOLT OSZTALY, ES NEM A FORRAS SZOVEGE ===
   *
   * A komponens megjegyzese SZO SZERINT idezi az elvetett 1a lap erteket
   * (`-0.015em`), mert azt ki kell mondani, hogy azt NE hasznaljuk. Egy
   * forras-szovegre mero tagadas ezen azonnal elbukna -- a sajat magyarazatunk
   * elegitene ki. A kirajzolt `className` ezt a kerdest fel sem veti.
   *
   * === AMIT MER, ES AMIT NEM ===
   *
   * A jsdom nem szamol elrendezest: azt, hogy a cim TENYLEG 36 pixel, csak a
   * kitelepitett lapon lehet megnezni. Amit ez bizonyit: a toresponthoz kotott
   * ertek OTT VAN, es az elvetett lap erteke NINCS ott.
   */
  /**
   * HAROM ALLITAS, HAROM NEVVEL -- ES EZ NEM SZOROSZAPORITAS.
   *
   * Elso valtozatban mind a het `expect` EGY `it`-ben allt. A kalibracio
   * ekkor haromfele rontasra HAROMSZOR ugyanazt a nevet adta vissza, tehat a
   * piros NEVE nem mondta meg, MELYIK ertek romlott el -- csak a sor. A
   * mercenk viszont a nev: "a pirosak szama egyezhet, mikozben a halmaz mas".
   *
   * Harom nevvel a kalibracio maga bizonyitja, hogy a harom ertek KULON all.
   */
  const cimet = () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    return screen.getByTestId("vaz-termek-nev").className
  }

  it("a cím asztalon a terv 36 pixeles alakját viseli", () => {
    const osztaly = cimet()

    expect(osztaly).toContain("lg:text-[36px]")
    expect(osztaly).toContain("lg:leading-[1.1]")
    expect(osztaly).toContain("lg:tracking-[-0.02em]")
  })

  /**
   * A `text-2xl` sajat sorkoze 32 pixel (1.333), a terve 1.15. A meret
   * onmagaban tehat NEM allitja be a sorkozt -- enelkul az allitas nelkul a
   * meret helyes lenne es a sorkoz nem, es semmi nem szolna.
   */
  it("a töréspont alatt a terv 24 pixeles alakját viseli", () => {
    const osztaly = cimet()

    expect(osztaly).toContain("text-2xl")
    expect(osztaly).toContain("leading-[1.15]")
  })

  /**
   * AZ ELVETETT 1a LAP ERTEKEI. Ket token-ertekunk mar jott onnan (a keret es
   * a halvany felulet); ez a harmadik hely, ahol ugyanaz a tevedes
   * megtortenhetne.
   *
   * A TAGADAS A KIRAJZOLT OSZTALYRA MER, nem a forras szovegere: a komponens
   * megjegyzese SZO SZERINT idezi a `-0.015em` erteket, mert ki kell mondani,
   * hogy azt ne hasznaljuk. Egy forras-szovegre mero tagadas ezen elbukna.
   */
  it("az elvetett tervlap címméretét nem viseli", () => {
    const osztaly = cimet()

    expect(osztaly).not.toContain("29px")
    expect(osztaly).not.toContain("-0.015em")
  })

  it("kategória nélkül a lánc üres", () => {
    expect(besorolasLanc({ id: "p", title: "x" } as never)).toEqual([])
  })

  it("a lánc a gyökér nélkül, sorrendben áll elő", () => {
    expect(besorolasLanc(TERMEK, KATEGORIAK)).toEqual([
      "Tesztek, mérés, vezérlés",
      "TDS mérők",
    ])
  })

  /**
   * A LEÍRÁS A FÜLEK DOBOZÁBAN JELENIK MEG, JELÖLŐKÉNT.
   *
   * Ez az állítás SZÁNDÉKOSAN nem a komponens nevére szól, hanem a
   * viselkedésre: a leírás a `fulek` dobozban áll, és a `<strong>` valódi
   * jelölőként renderelődik, nem szövegként.
   *
   * Így akkor is érvényes marad, ha a fülek komponense cserélődik -- és épp ez
   * történt: a saját leírás-blokkom helyére a #50 már beolvadt fül-komponense
   * került, hogy a Codex munkája ne essen ki a műszaki lapról.
   */
  it("a leírás a fülek dobozában, jelölőként jelenik meg", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const fulek = document.querySelector('[data-vaz-szakasz="fulek"]')
    expect(fulek?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(fulek?.querySelector("strong")).toBeTruthy()
    expect(fulek?.textContent).not.toContain("<strong>")
  })

  /**
   * A HATAR-ALLITAS: EGY KILENC KARAKTERES LEIRAS IS MEGJELENIK.
   *
   * MIERT KELL, ES MIERT EPP EZ AZ ALAK. A doboz feltetele ma az, hogy a
   * megtisztitott leiras NEM ures -- nincs benne hossz-kuszob, es nem is szabad,
   * hogy legyen. Egy kuszob kezenfekvo lenne (a legrovidebb leiras hat
   * karakter), es EPP A LEGHASZNOSABB adatot rejtene el.
   *
   * MERVE a teljes bolton (acrobot, 2026-09-08, mind az 1492 termek), A
   * MEGTISZTITOTT SZOVEGEN: negyven karakter alatt 25 termek all, szaz alatt
   * 82 -- es ezek nem torott sorok, hanem tomor muszaki specek:
   *
   * A "MEGTISZTITOTT" JELOLES NEM SZORSZALHASOGATAS, ES EPP A FENTI ERVET ERINTI.
   * Ugyanez a ket szam a NYERS `description` mezon 19 es 70. A doboz a
   * MEGTISZTITOTT szoveget jeleniti meg, tehat egy kesobbi hossz-kuszob is azon
   * vagna -- vagyis a 25 az ervenyes szam ehhez az ervhez, a 19 nem. Aki a nyers
   * mezon ellenorizne, 19-et kapna, es nem csak a szamot tartana gyanusnak,
   * hanem az ervet is.
   *
   * (A korabbi valtozat 81-et irt a szaz alatti sorra. Az a szam egyik meressel
   * sem all elo: tisztitottan 82, kisebb-egyenlovel 83. Valoszinuleg egy
   * korabbi, mas alaku tisztitassal keszult -- de mivel nem tudom reprodukalni,
   * a mert ertek all a helyen, nem a regi.)
   *
   *   eheim-skim-350-felszinleszivo            9 karakter   "300l/h 5W"
   *   megaveggiemag-magneses-algalap-csipesz  20 karakter   "19mm uvegvastagsagig"
   *   resun-wave-maker-hwm2000-600l-h         31 karakter   "3 Watt 600 liter/ora 60 literig"
   *
   * Egy kesobbi kor "megtisztitana" a dobozt egy minimum-hosszal, es senki nem
   * venne eszre, hogy huszonot termekrol tuntette el az EGYETLEN muszaki adatot.
   * Ez az allitas azert all itt, hogy az a kor PIROSAT kapjon.
   *
   * ES A JELOLO NELKULI ALAK KULON SZAMIT: a tisztito 1175 termeknel jelolot lat,
   * de ezeknel a rovideknel NEM -- ha valaha a jelolo megletetol fugghetne a
   * megjelenes, ez az allitas fogja meg.
   */
  it("kilenc karakteres, jelölő nélküli leírás is megjelenik", () => {
    const rovid = {
      ...(TERMEK as object),
      description: "300l/h 5W",
    } as never

    render(<LapVaz tartalom={vazTartalom(rovid)} />)

    const fulek = document.querySelector('[data-vaz-szakasz="fulek"]')
    expect(fulek?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(fulek?.textContent).toContain("300l/h 5W")
  })

  /**
   * ES A MASIK OLDAL: MEZO NELKUL A DOBOZ VARAKOZIK.
   *
   * A ket allitas egyutt mondja meg a hatart: nem a HOSSZ dont, hanem hogy VAN-E
   * mezo. A boltban 266 termeknek nincs (1492-bol), es URES sztring EGY SINCS --
   * vagyis a "van, de semmi" eset nem letezik.
   */
  it("leírás nélkül a fülek doboz üresen marad", () => {
    const nincs = { ...(TERMEK as object), description: null } as never

    render(<LapVaz tartalom={vazTartalom(nincs)} />)

    const fulek = document.querySelector('[data-vaz-szakasz="fulek"]')
    expect(fulek?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  /**
   * A LÉNYEG: AMINEK NINCS FORRÁSA, AZ ÜRESEN MARAD. Ez nem hiányosság, hanem a
   * kikötés -- kitalált adat nem kerül a lapra.
   *
   * A műszaki paraméterek strukturáltan sehol nem állnak (a leírásba ágyazott
   * táblázatokban élnek), a csomagajánlatnak, a tartozékoknak és a hasonló
   * termékeknek nincs forrásuk, a méretezés-segéd pedig számítás, nem adat.
   */
  it("forrás nélküli dobozok üresen maradnak", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    for (const kulcs of [
      "meretezes-seged",
      "csomagajanlat",
      "kiegeszitok",
      "hasonlo",
    ]) {
      const doboz = document.querySelector(`[data-vaz-szakasz="${kulcs}"]`)
      expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
    }
  })

  /**
   * ÉS A MÁSIK IRÁNY: ami MEGVAN, az NEM maradhat üresen. E nélkül egy elrontott
   * leképezés (rossz kulcsnév, elgépelt mező) csendben visszaadna egy teljesen
   * üres vázat, és a "minden doboz a helyén" állítás igaz maradna rá.
   */
  it("a meglévő adat dobozai NEM üresek", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    for (const kulcs of ["cimsor", "foto", "fulek"]) {
      const doboz = document.querySelector(`[data-vaz-szakasz="${kulcs}"]`)
      expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    }
  })

  /**
   * AZ ELERHETOSEG-REKESZ 2026-09-10 OTA KIESIK A FENTI LISTABOL, ES EZ NEM
   * GYENGITES, HANEM PONTOSITAS.
   *
   * A "Kiszereles" sor akkor kerult ki ebbol a rekeszbol (a kiszereles a termek
   * adata, nem az elerhetoseg). Ez a fixtura CSAK `unas_unit`-ot visel, tehat a
   * rekesznek MA URESNEK kell lennie -- es a katalogusban ez a tobbseg: 1478
   * termek az 1492-bol (merve 2026-09-10 a stage boltban).
   *
   * KET ALLITAS, NEM EGY: a masodik nelkul az elso ugyanugy zold lenne egy olyan
   * valtozatra, ami a rekeszt SOHA nem tolti fel. Az ures allapot csak akkor
   * lelet, ha a teli allapot is merve van.
   */
  it("az elérhetőség-rekesz üres, ha csak kiszerelés van, és a termék nem vehető meg", () => {
    render(<LapVaz tartalom={vazTartalom(ELFOGYOTT)} />)

    const doboz = document.querySelector('[data-vaz-szakasz="elerhetoseg"]')

    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
    expect(screen.queryByTestId("vaz-bolti-atvetel")).toBeNull()
  })

  /**
   * A BOLTI ATVETEL SORA (kartya 5b558e4c): a megveheto termeken all, ugyanazon a feltetelen, amin a hatter a bolti atvetelt
   * engedi. MI PIROSIT: a sor a megveheto termeken hianyzik; a nem megveheton (kezelt keszlet, nulla, utanrendeles nelkul) megjelenik;
   * a nyitvatartas nem a `ceg.ts`-bol jon; a sor azonnali atvetelt iger ("Ma", "-ig").
   */
  it("a megvehető terméken a rekesz a bolti átvétel sorát mutatja, ígéret nélkül, a cég nyitvatartásával", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const doboz = document.querySelector('[data-vaz-szakasz="elerhetoseg"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    const sor = screen.getByTestId("vaz-bolti-atvetel").textContent ?? ""
    expect(sor).toBe(
      `Bolti átvételIngyenes, nyitvatartási időbenNyitva: ${CEG_NYITVA.join(", ")}`,
    )
    expect(sor).not.toMatch(/\bMa\b|-ig\b/)
  })

  it("`atvetelKulon` mellett a rekesz NEM rajzolja ki a bolti átvétel sorát (az A v2 lap külön blokkja viszi), és üres marad", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          true,
        )}
      />,
    )

    expect(screen.queryByTestId("vaz-bolti-atvetel")).toBeNull()
    const doboz = document.querySelector('[data-vaz-szakasz="elerhetoseg"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  it("utánrendelhető termék is a bolti átvétel sorát kapja (a háttér ott is engedi)", () => {
    render(
      <LapVaz
        tartalom={vazTartalom({
          ...(ELFOGYOTT as object),
          variants: [{ ...ELFOGYOTT_VALTOZAT, allow_backorder: true }],
        } as never)}
      />,
    )

    expect(screen.getByTestId("vaz-bolti-atvetel")).toBeTruthy()
  })

  it("az elérhetőség-rekesz NEM üres, ha valódi elérhetőségi adat van", () => {
    const termek = {
      ...(TERMEK as object),
      metadata: {
        ...(TERMEK as { metadata: Record<string, unknown> }).metadata,
        unas_minimum_order_quantity: "10",
      },
    }

    render(<LapVaz tartalom={vazTartalom(termek as never)} />)

    const doboz = document.querySelector('[data-vaz-szakasz="elerhetoseg"]')

    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
  })

  /**
   * AZ ELO ALLAT LAPJAN A REKESZ A MAR DONTOTT BOLTI ATVETELI MONDATOT MUTATJA (task t-20261116-keszletdoboz-eloallat, acrobot 53793).
   * MI PIROSIT: a mondat nem jelenik meg a sotet (elo allat) lapon, vagy a vilagos lapon is megjelenik (a vilagos lapon a rekesz
   * tovabbra is ures, ha csak kiszereles van); a mondat nem a kozos konstans; a rekesz az elo allat lapjan ures marad.
   */
  it("az élő állat lapján az elérhetőség-rekesz a közös konstans mondatát mutatja, a világos lapon nem", () => {
    const KORALL = [
      { id: "k1", name: "Korallok", mpath: "k1", parent_category_id: null },
    ]
    const { unmount } = render(
      <LapVaz
        vilag="sotet"
        tartalom={vazTartalom(
          { ...(TERMEK as object), categories: KORALL } as never,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KORALL as never,
        )}
      />,
    )
    const doboz = document.querySelector('[data-vaz-szakasz="elerhetoseg"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(screen.getByTestId("vaz-eloallat-atvetel").textContent).toBe(
      ELO_ALLAT_FIGYELMEZTETES,
    )
    unmount()

    // a vilagos lap: a fixtura csak kiszerelest visel es nem veheto meg, a rekesz ures, a mondat nincs
    render(
      <LapVaz
        tartalom={vazTartalom(
          ELFOGYOTT,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KATEGORIAK,
        )}
      />,
    )
    expect(
      document
        .querySelector('[data-vaz-szakasz="elerhetoseg"]')
        ?.getAttribute("data-vaz-ures"),
    ).toBe("igen")
    expect(screen.queryByTestId("vaz-eloallat-atvetel")).toBeNull()
  })

  it("`atvetelKulon` az élő állat saját mondatát sem rajzolja (a külön doboz mondja), a rekesz üres marad", () => {
    const KORALL = [
      { id: "k1", name: "Korallok", mpath: "k1", parent_category_id: null },
    ]
    render(
      <LapVaz
        vilag="sotet"
        tartalom={vazTartalom(
          { ...(TERMEK as object), categories: KORALL } as never,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          KORALL as never,
          undefined,
          undefined,
          undefined,
          true,
        )}
      />,
    )
    expect(screen.queryByTestId("vaz-eloallat-atvetel")).toBeNull()
    expect(screen.queryByTestId("vaz-bolti-atvetel")).toBeNull()
  })

  /**
   * KÉP NÉLKÜLI TERMÉK: a fotó doboza üres marad, és a többi változatlan. A
   * katalógusban van kép nélküli termék, tehát ez nem elméleti eset.
   */
  /**
   * A FOTO SLOT HAROM ALLITASA. A harmadik nem adodik az elso kettobol, es epp
   * az a fontos: hogy az ATADOTT tartalom NEM MELLE kerul, hanem HELYETTE.
   * Enelkul egy olyan valtozat is zold maradna, ami mind a kettot kirajzolja --
   * a galeriat ES a vaz egykepes fotojat.
   */
  it("átadott fotó rész a fotó dobozba kerül", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK,
          undefined,
          undefined,
          <div data-testid="sajat-galeria">galéria</div>,
        )}
      />,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="foto"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(screen.getByTestId("sajat-galeria")).toBeTruthy()
  })

  it("átadott fotó rész HELYETT áll, nem mellette", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK,
          undefined,
          undefined,
          <div data-testid="sajat-galeria">galéria</div>,
        )}
      />,
    )

    // a vaz sajat egykepes fotoja NEM jelenhet meg mellette
    expect(document.querySelectorAll('[data-testid="vaz-foto"]')).toHaveLength(
      0,
    )
  })

  it("átadott fotó rész nélkül a váz saját fotója áll ott", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const doboz = document.querySelector('[data-vaz-szakasz="foto"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(document.querySelector('[data-testid="sajat-galeria"]')).toBeNull()
  })

  it("kép nélküli terméknél a fotó doboza üres", () => {
    const kepNelkul = {
      ...(TERMEK as object),
      thumbnail: null,
      images: [],
    } as never
    render(<LapVaz tartalom={vazTartalom(kepNelkul)} />)

    const foto = document.querySelector('[data-vaz-szakasz="foto"]')
    expect(foto?.getAttribute("data-vaz-ures")).toBe("igen")

    const cimsor = document.querySelector('[data-vaz-szakasz="cimsor"]')
    expect(cimsor?.getAttribute("data-vaz-ures")).toBe("nem")
  })

  /**
   * A MÁR BEOLVADT MUNKA BEFOGADÁSA. Acrobot kikötése: ezek nem újraépítendők,
   * a váznak be kell fogadnia őket.
   *
   * Régió nélkül a `mennyiség` doboz üres marad -- ez nem hiba, hanem az, hogy
   * ár és készlet régió nélkül nem értelmezhető.
   */
  it("aktív vásárlási állapottal a mennyiség doboz nem üres", () => {
    render(
      <VasarlasProvider product={TERMEK}>
        <LapVaz tartalom={vazTartalom(TERMEK, true)} />
      </VasarlasProvider>,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="mennyiseg"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
  })

  /**
   * AZ EGYSEGAR-SOR AZ AR REKESZEBEN ALL (audit P1/3). MI PIROSIT: ha a sor
   * nincs bekotve a vazba (a tiszta fuggveny es a sor kulon-kulon zold, a lapon
   * mégsem latszik); ha kitalalt nevu termeken is megjelenik; ha nem az ar
   * rekeszeben, hanem masutt all.
   */
  it("az egységár az ár rekeszében áll, ha a névben egyértelmű a kiszerelés", () => {
    const arral = (cim: string) =>
      ({
        ...(TERMEK as object),
        title: cim,
        variants: [
          {
            id: "v1",
            sku: "SO-20",
            options: [],
            calculated_price: {
              calculated_amount: 20000,
              original_amount: 20000,
              currency_code: "huf",
              calculated_price: { price_list_type: "default" },
            },
          },
        ],
      }) as never

    const so = arral("Tengeri só 20 kg")
    render(
      <VasarlasProvider product={so}>
        <LapVaz tartalom={vazTartalom(so, true)} />
      </VasarlasProvider>,
    )
    const arDoboz = document.querySelector('[data-vaz-szakasz="ar"]')
    expect(
      arDoboz?.querySelector('[data-testid="vaz-egysegar"]')?.textContent,
    ).toMatch(/Ft\/kg$/)
    cleanup()

    const szorzos = arral("Eledel 4x25g")
    render(
      <VasarlasProvider product={szorzos}>
        <LapVaz tartalom={vazTartalom(szorzos, true)} />
      </VasarlasProvider>,
    )
    expect(document.querySelector('[data-testid="vaz-egysegar"]')).toBeNull()
  })

  /**
   * A KISZERELES SORANAK HELYE KET REKESZ KOZOTT DOL EL, ES EZT KET ALLITAS
   * MERI -- KULON-KULON.
   *
   * Egy allitas, ami csak annyit nez, hogy a sor VALAHOL megjelenik, ugyanugy
   * zold lenne egy olyan valtozatra, ami MINDIG ugyanabba a rekeszbe teszi.
   * A hely maga a viselkedes, tehat azt kell merni.
   *
   * A dontes acrobote (2026-09-10) es NEM a tervbol jon: a "Kiszereles" szo
   * nulla talalat a tervfajlban. Az indoklas a `KiszerelesSor` fejleceben all.
   */
  it("egyedi példánynál a kiszerelés az ár rekeszébe kerül", () => {
    const egyedi = {
      ...(TERMEK as object),
      metadata: {
        ...(TERMEK as { metadata: Record<string, unknown> }).metadata,
        // valodi kiszereles (szamjegyes): a szamjegy nelkuli "db" mertekegyseg, azt a sor nem irja ki (acrobot 72071)
        unas_unit: "475 g",
        unique_piece: true,
      },
    }

    render(
      <VasarlasProvider product={egyedi as never}>
        <LapVaz tartalom={vazTartalom(egyedi as never, true)} />
      </VasarlasProvider>,
    )

    const arDoboz = document.querySelector('[data-vaz-szakasz="ar"]')
    const mennyisegDoboz = document.querySelector(
      '[data-vaz-szakasz="mennyiseg"]',
    )

    expect(arDoboz?.querySelector('[data-testid="vaz-egyseg"]')).toBeTruthy()
    expect(
      mennyisegDoboz?.querySelector('[data-testid="vaz-egyseg"]'),
    ).toBeNull()
  })

  it("nem egyedi példánynál a kiszerelés a mennyiség rekeszébe kerül, és a szám nélküli mértékegység (db) nem kiszerelés: a sor nem áll ott", () => {
    const csomag = {
      ...(TERMEK as object),
      metadata: {
        ...(TERMEK as { metadata: Record<string, unknown> }).metadata,
        unas_unit: "475 g",
      },
    } as never
    render(
      <VasarlasProvider product={csomag}>
        <LapVaz tartalom={vazTartalom(csomag, true)} />
      </VasarlasProvider>,
    )

    const arDoboz = document.querySelector('[data-vaz-szakasz="ar"]')
    const mennyisegDoboz = document.querySelector(
      '[data-vaz-szakasz="mennyiseg"]',
    )

    expect(
      mennyisegDoboz?.querySelector('[data-testid="vaz-egyseg"]'),
    ).toBeTruthy()
    expect(arDoboz?.querySelector('[data-testid="vaz-egyseg"]')).toBeNull()

    cleanup()
    // a katalogus mind az 1492 termeke "db"-t visel: az nem kiszereles, a sor nem rajzolodik ki
    render(
      <VasarlasProvider product={TERMEK}>
        <LapVaz tartalom={vazTartalom(TERMEK, true)} />
      </VasarlasProvider>,
    )
    expect(screen.queryByTestId("vaz-egyseg")).toBeNull()
  })

  it("vásárlási állapot nélkül a mennyiség doboz üresen marad", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const doboz = document.querySelector('[data-vaz-szakasz="mennyiseg"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  /**
   * A 13. DOBOZ: A HASONLO TERMEKEK.
   *
   * Ket allitas, mert az egyik nem adodik a masikbol: hogy a KAPOTT lista a
   * terv dobozaba kerul, ES hogy forras nelkul a doboz VARAKOZIK. A masodik
   * nelkul egy olyan valtozat is zold maradna, ami mindig kitoltottnek jeloli
   * a dobozt.
   */
  it("átadott hasonló résszel a hasonló doboz nem üres", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK_KAPCSOLATTAL,
          undefined,
          <div>hasonló lista</div>,
        )}
      />,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="hasonlo"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(doboz?.textContent).toContain("hasonló lista")
  })

  it("átadott hasonló rész nélkül a hasonló doboz üresen marad", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const doboz = document.querySelector('[data-vaz-szakasz="hasonlo"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  /**
   * A KIEGESZITO DOBOZ UGYANAZ A SZERZODES, MASIK LISTA -- ES A DOBOZ MAR ALLT.
   *
   * A vazban a `kiegeszitok` doboz ("Ami meg kellhet hozza") a kezdetektol ott
   * volt, es URESEN varakozott: az iro oldal irja a kulcsot, a kirakat nem
   * olvasta. Szakadas, nem hianyzo kepesseg.
   */
  it("átadott kiegészítő résszel a kiegészítő doboz nem üres", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK_CSAK_KIEGESZITOVEL,
          undefined,
          undefined,
          undefined,
          undefined,
          <div>kiegészítő lista</div>,
        )}
      />,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="kiegeszitok"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(doboz?.textContent).toContain("kiegészítő lista")
  })

  it("kiegészítő azonosító NÉLKÜL a doboz üresen marad, a rész átadása ellenére", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK,
          undefined,
          undefined,
          undefined,
          undefined,
          <div>kiegészítő lista</div>,
        )}
      />,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="kiegeszitok"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  /**
   * A KET LISTA FUGGETLENSEGE -- ES EZ AZ AZ ALLITAS, AMIERT A KET FENTI LETEZIK.
   *
   * Mind a ketto zold maradna akkor is, ha a ket slot ugyanarra a kulcsra nez:
   * egy hasonlo-azonositokkal all termek megtoltene a kiegeszito dobozt is.
   *
   * Ezert a bemenet olyan, ahol MINDEN MAS FELTETEL IGAZ, es csak a kulcs ter
   * el -- es MIND A KET reszt atadjuk, hogy a dontes tenyleg az azonositokon
   * alljon, ne azon, mit adtunk at.
   */
  it("csak kiegészítővel: a kiegészítő doboz telik meg, a hasonló ÜRES marad", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK_CSAK_KIEGESZITOVEL,
          undefined,
          <div>hasonló lista</div>,
          undefined,
          undefined,
          <div>kiegészítő lista</div>,
        )}
      />,
    )

    const kiegeszitok = document.querySelector(
      '[data-vaz-szakasz="kiegeszitok"]',
    )
    const hasonlo = document.querySelector('[data-vaz-szakasz="hasonlo"]')

    expect(kiegeszitok?.textContent).toContain("kiegészítő lista")
    expect(hasonlo?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  it("csak hasonlóval: a hasonló doboz telik meg, a kiegészítő ÜRES marad", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK_KAPCSOLATTAL,
          undefined,
          <div>hasonló lista</div>,
          undefined,
          undefined,
          <div>kiegészítő lista</div>,
        )}
      />,
    )

    const kiegeszitok = document.querySelector(
      '[data-vaz-szakasz="kiegeszitok"]',
    )
    const hasonlo = document.querySelector('[data-vaz-szakasz="hasonlo"]')

    expect(hasonlo?.textContent).toContain("hasonló lista")
    expect(kiegeszitok?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  /**
   * ES A HARMADIK ALLITAS ARROL SZOL, AMIT A SLOT NEM VIHET EL.
   *
   * A hasonlo lista a vasarlasi resztol FUGGETLENUL kerul a helyere. Ha a ket
   * slot valaha egymasba csuszna (ugyanaz a kulcs, elirt sorrend), az EGYIK
   * doboz csendben elnyelne a masik tartalmat -- es a ket fenti allitas kulon
   * futtatva ettol meg zold maradna.
   */
  it("a vásárlási rész és a hasonló lista külön dobozba kerül", () => {
    render(
      <VasarlasProvider product={TERMEK_KAPCSOLATTAL}>
        <LapVaz
          tartalom={vazTartalom(
            TERMEK_KAPCSOLATTAL,
            true,
            <div>hasonló lista</div>,
          )}
        />
      </VasarlasProvider>,
    )

    const mennyiseg = document.querySelector('[data-vaz-szakasz="mennyiseg"]')
    const hasonlo = document.querySelector('[data-vaz-szakasz="hasonlo"]')

    expect(mennyiseg?.textContent).not.toContain("hasonló lista")
    expect(hasonlo?.textContent).toContain("hasonló lista")
  })

  /**
   * A NEGY DOBOZ KULON ALL -- ES EZ AZ AZ ALLITAS, AMIERT EZ A KOR LETEZIK.
   *
   * A terv a jobb oszlopot negy dobozra bontja, es eddig mind a negy tartalma
   * EGY dobozban allt. Egy allitas, ami csak annyit mond, hogy "a mennyiseg
   * doboz nem ures", ezt a valtozast NEM latta volna: az a doboz eddig is tele
   * volt. Ezert a negy dobozt KULON-KULON kell megnevezni.
   */
  /**
   * EGY ERTEKKEL A VALASZTO BLOKK NEM JELENIK MEG -- ES A "NEM JELENIK MEG"
   * PONTOS ALAKJA SZAMIT.
   *
   * A vaz SZAKASZA a 2026-09-10-i valtozas ota akkor is a DOM-ban all, ha ures
   * (`data-vaz-ures="igen"`, `display: contents`, helyet nem foglal) -- az a
   * meresi felulet, es szandekosan marad. Amit itt allitunk: a szakaszban
   * NINCS sem cimke, sem opcio-gomb, es a rekesz uresnek van jelolve.
   *
   * Ez a mai adaton MINDEN lap: 1492 termekbol 1492 egy ertekes.
   */
  it("egy értékkel a választó blokk nem jelenik meg", () => {
    render(
      <VasarlasProvider product={TERMEK}>
        <LapVaz tartalom={vazTartalom(TERMEK, true)} />
      </VasarlasProvider>,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="valaszto"]')

    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
    expect(doboz?.querySelector('[data-testid="opcio-cimke"]')).toBeNull()
    expect(doboz?.querySelector('[data-testid="option-button"]')).toBeNull()
  })

  /**
   * KET ERTEKKEL OTT VAN, ES A CIMKE AZ OPCIO-CSOPORT SAJAT NEVE.
   *
   * A regi alak `{title} választása` volt; a terv a csoport NEVET mutatja,
   * toldalek nelkul. A fixtura csoportja SZANDEKOSAN "Méret", nem "Kivitel" --
   * egy "Kivitel" nevu fixturan nem latszana, hogy a nev valoban a csoportbol
   * jon.
   *
   * A szoveget `textContent`-tel nezzuk, nem reszszo-keresessel: epitett
   * HTML-ben a React hidratacios jelolot ekelhet a szo koze
   * (`Kivitel<!-- --> valasztasa`), es akkor egy substring-kereses nem talalja
   * meg azt, ami ott van.
   */
  it("két értékkel a blokk ott van, és a címke a csoport neve", () => {
    render(
      <VasarlasProvider product={TERMEK_KET_OPCIOS}>
        <LapVaz tartalom={vazTartalom(TERMEK_KET_OPCIOS, true)} />
      </VasarlasProvider>,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="valaszto"]')
    const cimke = doboz?.querySelector('[data-testid="opcio-cimke"]')

    expect(doboz?.getAttribute("data-vaz-ures")).toBe("nem")
    expect(cimke?.textContent).toBe("Méret")
    expect(cimke?.textContent).not.toContain("választása")
    expect(
      doboz?.querySelectorAll('[data-testid="option-button"]'),
    ).toHaveLength(2)
  })

  /**
   * A CSENDES RES: VILAGOS VILAGU EGYEDI DARAB.
   *
   * A `TERMEK` kategoriai technikaiak, tehat a vilag VILAGOS -- a vaz a sajat
   * `Foto` komponenset rakja a helyere, nem a galeriat. A jelveny es az igeret
   * eddig csak a galeriaban allt.
   */
  it("világos világú egyedi darabon is ott a jelvény és az ígéret", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK_VILAGOS_EGYEDI)} />)

    const foto = document.querySelector('[data-vaz-szakasz="foto"]')

    expect(
      foto?.querySelector('[data-testid="unique-piece-badge"]'),
    ).not.toBeNull()
    expect(
      foto?.querySelector('[data-testid="unique-piece-promise"]'),
    ).not.toBeNull()
  })

  /**
   * A TAGADO PAR, ES ENELKUL A FENTI ALLITAS A DOBOZ LETEZESET MERNE: egy
   * valtozat, ami MINDEN termekre kiteszi a jelvenyt, ugyanugy zold lenne.
   */
  it("nem egyedi darabon nincs se jelvény, se ígéret", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const foto = document.querySelector('[data-vaz-szakasz="foto"]')

    expect(foto?.querySelector('[data-testid="unique-piece-badge"]')).toBeNull()
    expect(
      foto?.querySelector('[data-testid="unique-piece-promise"]'),
    ).toBeNull()
  })

  it("az ár, a választó és a mennyiség külön dobozba kerül", () => {
    /*
     * KET OPCIOS FIXTURA, 2026-09-10 ota: egy ertekkel a valaszto rekesz
     * SZANDEKOSAN ures (nincs mibol valasztani), es akkor ez az allitas nem a
     * doboz-szetvalasztast merne, hanem az uressegét.
     */
    render(
      <VasarlasProvider product={TERMEK_KET_OPCIOS}>
        <LapVaz tartalom={vazTartalom(TERMEK_KET_OPCIOS, true)} />
      </VasarlasProvider>,
    )

    for (const kulcs of ["ar", "valaszto", "mennyiseg"]) {
      const doboz = document.querySelector(`[data-vaz-szakasz="${kulcs}"]`)
      expect(doboz, kulcs).not.toBeNull()
      expect(doboz?.getAttribute("data-vaz-ures"), kulcs).toBe("nem")
    }

    // a gomb PONTOSAN a mennyiseg dobozban all, nem az arban
    const mennyiseg = document.querySelector('[data-vaz-szakasz="mennyiseg"]')
    const ar = document.querySelector('[data-vaz-szakasz="ar"]')
    expect(mennyiseg?.querySelector("button")).not.toBeNull()
    expect(ar?.querySelector("button")).toBeNull()
  })

  /**
   * ES A VALASZTO DOBOZ NEM AZ URES AGABOL DOL EL.
   *
   * Egy egyedi peldanynal a doboz maga is `null`-t adna -- de ha CSAK az
   * dontene, a vaz TELINEK jelolne egy uresen rajzolo dobozt. A kulonbseg
   * latszik a vevonek: egy telinek jelolt ures doboz nem varakozik, hanem
   * hianyzik.
   */
  it("egyedi példánynál a választó doboz üresen marad, nem telinek jelölve", () => {
    const egyedi = {
      ...(TERMEK as object),
      metadata: { unas_unit: "db", unique_piece: "true" },
    } as never

    render(
      <VasarlasProvider product={egyedi}>
        <LapVaz tartalom={vazTartalom(egyedi, true)} />
      </VasarlasProvider>,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="valaszto"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  /**
   * A KAPCSOLATFELVETEL DOBOZ -- HAROM ALLITAS, ES A HARMADIK TAGADO.
   *
   * Az elso ketto azt meri, ami OTT VAN. A harmadik azt, ami szandekosan NINCS:
   * a terv termek-specifikus mondata. Enelkul egy kesobbi kor "kiegeszithetne" a
   * dobozt egy kitalalt mondattal, es semmi nem szolna -- a doboz tovabbra is
   * telinek szamitana, es a ket meglevo allitas zold maradna.
   */
  it("a kapcsolatfelvétel doboz a bolt telefonszámát viseli, hívható linkként", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const link = screen.getByTestId("vaz-kerdezd-telefon")
    expect(link).toHaveTextContent(TELEFON_MEGJELENITVE)
    expect(link).toHaveAttribute("href", TELEFON_HIVAS)
  })

  it("a telefonszám réz SZÍNŰ szövegen áll, nem a felület tokenjén", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    expect(screen.getByTestId("vaz-kerdezd-telefon")).toHaveStyle({
      color: "var(--terv-kiemel-tinta)",
    })
  })

  it("a doboz NEM tartalmaz termék-specifikus mondatot", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    const doboz = document.querySelector('[data-vaz-szakasz="kerdezd"]')
    const szoveg = (doboz?.textContent ?? "").replace(/\s+/g, " ").trim()

    /*
     * A doboz szovege a CIME es a TELEFONSZAM, semmi mas. Barmi tovabbi mondat
     * csak kitalalt lehet: a tervbeli ket valtozat ("Ez a torzs 2019 ota nalunk
     * no...", "Tobb mint 20 akvariumot szereltunk fel...") termek-tudason all,
     * ami egyetlen mezobol sem vezetheto le.
     */
    const cim = "Kérdezd minket"
    expect(szoveg).toBe(`${cim}${TELEFON_MEGJELENITVE}`)
  })

  /**
   * A HASONLO DOBOZ CSAK AKKOR TELI, HA VAN MIT MUTATNIA.
   *
   * A hivo egy BURKOLO ELEMET ad at (`<div>` a Suspense korul), es az MINDIG
   * letezik -- a `VazDoboz` uressegi vizsgalata pedig a `children` letezeset
   * nezi, nem azt, hogy a benne allo szerver-komponens vegul rajzol-e valamit.
   *
   * A #147 ota a `RelatedProducts` gondozott kapcsolat nelkul `null`-t ad, ami
   * ma MINDEN termeknel igy van. A burkolo attol meg atmegy, tehat a doboz
   * TELINEK jelolt (folytonos keret, hatter, cim) es URESEN rajzol -- pontosan
   * az, amit a `VazDoboz` sajat fejlece tilt: "egy ures doboz, ami kesznek
   * latszik, rosszabb a hianyzonal".
   *
   * Ezert a dontes az ADATBOL jon, nem a doboz sajat ures againak eredmenyebol.
   */
  it("gondozott kapcsolat nélkül a hasonló doboz üresen marad, nem telinek jelölve", () => {
    render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK,
          undefined,
          <div data-testid="related-products-container" />,
        )}
      />,
    )

    const doboz = document.querySelector('[data-vaz-szakasz="hasonlo"]')
    expect(doboz?.getAttribute("data-vaz-ures")).toBe("igen")
  })

  it("a tizennégy doboz akkor is mind ott áll, ha csak a fele kap tartalmat", () => {
    render(<LapVaz tartalom={vazTartalom(TERMEK)} />)

    expect(document.querySelectorAll("[data-vaz-szakasz]")).toHaveLength(
      MUSZAKI_LAP_SZAKASZAI.length,
    )
  })
})

/**
 * A LEPTETO MERETE A TERVBOL -- ES AMIERT EPP EBBEN A SPECBEN ALL.
 *
 * === EGY SZABALY, KET HELY, ES AZ ALLITASOM ELOSZOR A HALOTT FELERE ULT ===
 *
 * A leptetobol KETTO letezik: egy a `product-actions/index.tsx`-ben (a regi
 * ag) es egy a `vasarlas/dobozok.tsx`-ben (a vaz). A ket alak ma beture
 * ugyanaz volt.
 *
 * Eloszor a `product-actions.component.spec.tsx`-be irtam az allitast, mert
 * ott mar renderelodik lepteto. A teszt PIROSAT adott -- es helyesen: az a
 * spec a `ProductActions`-t rendereli KOZVETLENUL, tehat a REGI ag leptetojet
 * kapja. Az a lepteto ma a vevo ele SOHA nem kerul: a kapu a sablon szintjen
 * all (`templates/index.tsx`), es a `hasznaljaVazat` mindket agan igazat ad.
 *
 * Vagyis egy zold allitas ott azt bizonyitotta volna, hogy a HALOTT masolat
 * helyes -- es kozben az elo alak barmikor elmozdulhatott volna nemán.
 *
 * Ezert all itt: ez a spec a `VasarlasProvider`-en at a VAZAT rendereli,
 * ugyanazt, amit a vevo lat.
 *
 * === AMIT NEM MER ===
 *
 * A festett meretet nem: a jsdom nem forditja le a Tailwind osztalyokat. Egy
 * elirt osztalynev (`h-[54pxx]`) ezen atmenne. A jeloles meglétet meri, nem a
 * kirajzolt pixelt.
 */
describe("a léptető mérete a tervből", () => {
  it("a mínusz és a plusz gomb viseli a mért méretet", () => {
    render(
      <VasarlasProvider product={TERMEK}>
        <LapVaz tartalom={vazTartalom(TERMEK, true)} />
      </VasarlasProvider>,
    )

    for (const cimke of ["Mennyiség csökkentése", "Mennyiség növelése"]) {
      const gomb = screen.getByLabelText(cimke)
      for (const jeloles of LEPTETO_GOMB_MERET.split(" ")) {
        expect(gomb.className).toContain(jeloles)
      }
    }
  })

  it("a mennyiség mezője viseli a mért méretet", () => {
    render(
      <VasarlasProvider product={TERMEK}>
        <LapVaz tartalom={vazTartalom(TERMEK, true)} />
      </VasarlasProvider>,
    )

    const mezo = screen.getByLabelText("Mennyiség")
    for (const jeloles of LEPTETO_MEZO_MERET.split(" ")) {
      expect(mezo.className).toContain(jeloles)
    }
  })

  /**
   * A SZAMOK LITERALKENT, szandekosan: a konstansbol olvasva az allitas
   * onmagat igazolna vissza, es barmilyen ertekre zold maradna.
   *
   * Az 54 UGYANAZ, mint a fo gombe (`FO_GOMB_MERET`). A tervben a ket elem
   * egy sorban all, es egy vonalban zar -- ha valaha kulonboznenek, az hiba.
   */
  it("a mért értékek: 54 magas, 42 széles gomb, 34 széles mező, 15 pixeles szám", () => {
    expect(LEPTETO_GOMB_MERET).toContain("h-[54px]")
    expect(LEPTETO_GOMB_MERET).toContain("w-[42px]")
    expect(LEPTETO_MEZO_MERET).toContain("h-[54px]")
    expect(LEPTETO_MEZO_MERET).toContain("w-[34px]")
    /**
     * A BETUMERET IS LITERAL, ES EDDIG KIMARADT.
     *
     * A fenti ciklus a konstansbol olvas, tehat ha valaki a konstansban irja at
     * a `text-[15px]`-et, a ciklus VELE EGYUTT MOZDUL es zold marad. Pontosan
     * az az eset, amit ez a doboz kizarni hivatott -- csak erre az egy ertekre
     * nem allt allitas.
     */
    expect(LEPTETO_MEZO_MERET).toContain("text-[15px]")
  })

  /**
   * A CSELEKVES-SOR KOZE 10 PIXEL, a terv 2a lapjarol (`display:flex; gap:10px`).
   *
   * ITT ALL, ES NEM A `dobozok.component.spec.tsx`-ben: a `MennyisegDoboz` a
   * vasarlasi kontextusbol olvas, es provider nelkul `null`-t ad. Kozvetlenul
   * renderelve tehat nem lenne mit merni -- a sort csak a felepitett lapon
   * lehet elerni.
   */
  it("a léptető és a fő gomb közt 10 pixel a köz", () => {
    render(
      <VasarlasProvider product={TERMEK}>
        <LapVaz tartalom={vazTartalom(TERMEK, true)} />
      </VasarlasProvider>,
    )

    // SZERKEZETI UT, NEM NEV SZERINTI: a mezo szuloje a lepteto kerete, annak
    // a szuloje a sor. Egy `closest(".gap-\\[10px\\]")` korben forogna --
    // azt keresne, amit allitani akar, es sosem tudna elbukni.
    const mezo = screen.getByLabelText("Mennyiség")
    const sor = mezo.parentElement?.parentElement

    expect(sor?.className).toContain("flex")
    expect(sor?.className).toContain("gap-[10px]")
  })
})

/**
 * A FOTO KESZLETE: A BOLYEGKEP IS A SORBA TARTOZIK.
 *
 * A `thumbnail` nem feltetlenul szerepel az `images` listaban -- a Medusa
 * kulon mezokent adja. Ha csak az `images` menne a sorba, akkor egy olyan
 * terméken, ahol a bolyegkep KULON all, a nagy kep indulaskor egy olyan fotot
 * mutatna, amire a sorbol NEM lehet visszakattintani.
 *
 * Ez a ket allitas KET FUGGETLEN erteket orz (a keszlet OSSZETETELE es a
 * SORRENDJE), ezert ket nevet kap.
 */
describe("a műszaki lap fotójának készlete", () => {
  const kepekkel = (thumbnail: string | null, urlek: string[]) =>
    ({
      title: "Teszt termék",
      thumbnail,
      images: urlek.map((u, i) => ({ id: `i${i}`, url: u })),
    }) as never

  it("a külön álló bélyegkép is bekerül a sorba", () => {
    const { container } = render(
      <Foto
        termek={kepekkel("https://pelda.hu/bolyeg.jpg", [
          "https://pelda.hu/a.jpg",
          "https://pelda.hu/b.jpg",
        ])}
      />,
    )

    expect(
      container.querySelectorAll('[data-testid="tovabbi-kep"]'),
    ).toHaveLength(3)
  })

  it("a bélyegkép áll elöl, tehát az látszik nagyban induláskor", () => {
    const { container } = render(
      <Foto
        termek={kepekkel("https://pelda.hu/bolyeg.jpg", [
          "https://pelda.hu/a.jpg",
        ])}
      />,
    )

    expect(
      container.querySelector('[data-testid="vaz-foto"]')?.getAttribute("src"),
    ).toContain("bolyeg")
  })

  /**
   * ES A TAGADAS: HA A BOLYEGKEP MAR BENNE VAN, NEM KERUL BE MEGEGYSZER.
   *
   * Enelkul a legtobb termek -- ahol a bolyegkep az elso kep -- egy
   * ketcsempes sort kapna EGY fotobol, es a ket csempe ugyanoda vinne.
   */
  it("a listában már szereplő bélyegkép nem duplázódik", () => {
    const { container } = render(
      <Foto
        termek={kepekkel("https://pelda.hu/a.jpg", [
          "https://pelda.hu/a.jpg",
          "https://pelda.hu/b.jpg",
        ])}
      />,
    )

    expect(
      container.querySelectorAll('[data-testid="tovabbi-kep"]'),
    ).toHaveLength(2)
  })
})

/**
 * A DOA-SOR: A TERV SZOVEGE, ES A HATARA.
 *
 * A tervlap 2a szakaszaban a "Kosárba" alatt all egy garancia-sor. A lapon
 * eddig sehol nem szerepelt (kartya `0d8bbbfb`).
 *
 * HAROM FUGGETLEN ERTEKET ORZUNK, ezert harom nev:
 *   1. hogy elo allatnal MEGJELENIK
 *   2. hogy muszaki terméknél NEM jelenik meg
 *   3. hogy a szoveg SZO SZERINT a tervbol valo
 *
 * A masodik nelkul egy olyan valtozat is atmenne, ami MINDEN lapra kiteszi --
 * es az elso allitas azt nem venne eszre, mert az csak a meglétet meri.
 */
describe("a szállítás és garancia blokk", () => {
  const ELO_ALLAT = {
    ...(TERMEK as object),
    categories: [
      { id: "k1", name: "Korallok", mpath: "k1", parent_category_id: null },
      {
        id: "k2",
        name: "SPS - Korallok",
        mpath: "k1.k2",
        parent_category_id: "k1",
      },
    ],
  } as never
  const VEGYSZER = {
    ...(TERMEK as object),
    categories: [
      {
        id: "t0",
        name: "Termékek",
        handle: "termekek",
        mpath: "t0",
        parent_category_id: null,
      },
      {
        id: "t1",
        name: "Tengeri só",
        handle: "tengeri-so",
        mpath: "t0.t1",
        parent_category_id: "t0",
      },
      {
        id: "t2",
        name: "Aquaforest",
        handle: "aquaforest-tengeri-so",
        mpath: "t0.t1.t2",
        parent_category_id: "t1",
      },
    ],
  } as never
  const rajzol = (termek: never) =>
    render(
      <VasarlasProvider product={termek}>
        <LapVaz tartalom={vazTartalom(termek, true)} />
      </VasarlasProvider>,
    )

  it("élő állat lapján az átvétel és garancia sor áll (nincs elhullási garancia az átvétel után), és az Élőállat-szállítás szakasz a lapon van", () => {
    rajzol(ELO_ALLAT)
    const blokk = screen.getByTestId("szallitas-garancia")
    expect(blokk.getAttribute("data-valtozat")).toBe("eloAllat")
    expect(screen.getByTestId("szallitas-garancia-cim").textContent).toBe(
      "Átvétel és garancia",
    )
    expect(screen.getByTestId("szallitas-elo-allat-sor").textContent).toBe(
      "Élő állatot csak a boltban, személyesen adunk át, és csak egészségeset. Az átvétel után elhullási garanciát nem vállalunk; részletek: Élőállat-szállítás.",
    )
    // the link lands on the section that is on the page
    expect(
      screen
        .getByText("Élőállat-szállítás", { selector: "a" })
        .getAttribute("href"),
    ).toBe("#eloallat-szallitas")
    expect(document.getElementById("eloallat-szallitas")).toBeTruthy()
    expect(screen.getByTestId("eloallat-jogi-mondat").textContent).toBe(
      "Felhívjuk szíves figyelmét, hogy a jelen hatályos törvények értelmében élő állatot (gerincest és gerinctelent egyaránt) nem áll módunkban házhoz szállítani. Minden esetben csak személyes átvétellel tudjuk átadni Önnek.",
    )
    // the old promise is gone, and no DOA mark
    expect(document.body.textContent).not.toContain("visszatérítjük")
    expect(screen.queryByTestId("doa-garancia")).toBeNull()
  })

  it("műszaki terméknél a jótállás sor áll, az ÁSZF-re hivatkozva, élő állatos szakasz nélkül", () => {
    rajzol(TERMEK)
    /* ISMERT POZITIV KONTROLL: a vasarlasi resz TENYLEG felallt. */
    expect(
      document.querySelector('[data-vaz-szakasz="mennyiseg"]'),
    ).toBeTruthy()
    const blokk = screen.getByTestId("szallitas-garancia")
    expect(blokk.getAttribute("data-valtozat")).toBe("technikai")
    expect(screen.getByTestId("szallitas-jotallas").textContent).toBe(
      "Jótállás: a jótállás feltételeit az Általános Szerződési Feltételek tartalmazzák.",
    )
    expect(
      screen.getByText("Általános Szerződési Feltételek").getAttribute("href"),
    ).toMatch(/\/jogi\/aszf$/)
    expect(screen.queryByTestId("szallitas-felbontott")).toBeNull()
    expect(screen.queryByTestId("eloallat-szallitas")).toBeNull()
  })

  it("a termék saját listájában csak az alkategória áll (pl. algaírtók), a szülő a katalógusból jön: a lap vegyszer blokkot kap", () => {
    const termek = {
      ...(TERMEK as object),
      categories: [
        {
          id: "a",
          name: "Algaírtók",
          handle: "algairtok",
          parent_category_id: "v",
        },
      ],
    } as never
    const katalogus = [
      {
        id: "t",
        name: "Termékek",
        handle: "termekek",
        parent_category_id: null,
      },
      {
        id: "v",
        name: "Vízkezelés",
        handle: "vizkezeles",
        parent_category_id: "t",
      },
      {
        id: "a",
        name: "Algaírtók",
        handle: "algairtok",
        parent_category_id: "v",
      },
    ]
    render(
      <VasarlasProvider product={termek}>
        <LapVaz
          tartalom={vazTartalom(
            termek,
            true,
            undefined,
            undefined,
            undefined,
            undefined,
            katalogus,
          )}
        />
      </VasarlasProvider>,
    )
    expect(
      screen.getByTestId("szallitas-garancia").getAttribute("data-valtozat"),
    ).toBe("vegyszer")
  })

  it("vegyszer, adalék, só: a felbontott csomag sor áll (a szülő kategória handle-jére is), jótállás sor nélkül", () => {
    rajzol(VEGYSZER)
    expect(
      screen.getByTestId("szallitas-garancia").getAttribute("data-valtozat"),
    ).toBe("vegyszer")
    expect(screen.getByTestId("szallitas-felbontott").textContent).toBe(
      "Felbontott csomagot csak hibás vagy sérült terméknél veszünk vissza. A hibát 14 napon belül jelezd, fényképpel. Az elállásról és a jótállásról az ÁSZF-ben olvashatsz.",
    )
    expect(screen.queryByTestId("szallitas-jotallas")).toBeNull()
  })
})

/**
 * A VAZ KAPUJA NEM LEHET SZUKEBB, MINT A KOMPONENS DONTESE.
 *
 * === A MERT HIBA, AMI EZT AZ ALLITAST LETREHOZTA ===
 *
 * A #353 adott a `RelatedProducts`-nak masodik forrast (a legmelyebb
 * kategoriat), de ez a kapu valtozatlanul a GONDOZOTT azonositokat kerdezte.
 * Vagyis a slot ki sem kerult, es a komponens uj aga SOSEM futott le.
 *
 * Merve a kiszolgalt lapon, KET egymast koveto build utan: a szakasz tovabbra
 * is 2/42 lapon latszott -- pontosan annyin, ahany gondozott listaval
 * rendelkezik. A valtozas zolden ment at minden kapun, es NULLA hatasa volt.
 *
 * A kapu sajat fejlece mar akkor is kimondta a szabalyt ("ugyanazt a
 * fuggvenyt kerdezzuk meg, amit a komponens is"). A szabaly megvolt; en
 * valtoztattam meg az egyik felet, es a masikat nem.
 *
 * === MIERT KET IRANYBOL MERUNK ===
 *
 * Egy kapu ketfele romolhat el: SZUKEBB lesz a kelletenel (a mai hiba, a
 * doboz sosem jelenik meg), vagy TAGABB (a slot mindig bekerul, es a doboz
 * URESEN rajzol -- amit a `VazDoboz` fejlece kulon tilt). Ket allitas keriti
 * be, nem egy.
 */
describe("a hasonló doboz kapuja a tartalékot is ismeri", () => {
  /*
    A FIXTURAK A `TERMEK`-BOL EPULNEK, DE AZ `never` TIPUSU -- egy `never`
    ERTEKET NEM LEHET SZETTERITENI. Egy koztes `Record` alak kell hozza, es
    az `as never` marad a vegen, mert a `vazTartalom` bemenete is ilyen.
  */
  const ALAP = TERMEK as unknown as Record<string, unknown>
  const NINCS_GONDOZOTT = { ...ALAP, metadata: {} } as never
  const VAN_GONDOZOTT = {
    ...ALAP,
    metadata: { unas_similar_ids: "prod_1" },
  } as never
  const SZAKASZ = <div data-testid="hasonlo-proba">lista</div>

  const kapu = (termek: never, tartalek?: string) =>
    vazTartalom(
      termek,
      true,
      SZAKASZ,
      undefined,
      undefined,
      undefined,
      KATEGORIAK,
      tartalek,
    ).hasonlo

  it("gondozott lista nélkül, tartalék kategóriával a slot bekerül", () => {
    expect(kapu(NINCS_GONDOZOTT, "pcat_sps")).toBeTruthy()
  })

  it("gondozott lista és tartalék nélkül a slot NEM kerül be", () => {
    expect(kapu(NINCS_GONDOZOTT, undefined)).toBeFalsy()
  })

  /** ISMERT POZITIV KONTROLL: a regi ut valtozatlan. */
  it("gondozott listával a slot tartalék nélkül is bekerül", () => {
    expect(kapu(VAN_GONDOZOTT, undefined)).toBeTruthy()
  })
})

/**
 * PONTOSAN EGY H1 A TERMEKLAPON (SEO frontend FE-1, 2026-10-07). A sablon
 * Suspense-tartaleka ugyanazt a vazat rajzolja, es a streamelt elso HTML-ben a
 * tartalek es a vegleges lap is benne van. Merve a teszt kirakaton: ket egyforma
 * H1. MI PIROSIT: ha a tartalek is H1-et ad, vagy ha a vegleges lap nem.
 */
const TERMEK_NEVE = "Amtra TDS/EC digitális TDS mérő"

describe("a terméknév címsora", () => {
  it("a végleges lapon pontosan egy H1, a terméknévvel", () => {
    const { container } = render(<LapVaz tartalom={vazTartalom(TERMEK)} />)
    const h1 = container.querySelectorAll("h1")
    expect(h1).toHaveLength(1)
    expect(h1[0]?.textContent).toBe(TERMEK_NEVE)
    cleanup()
  })

  /*
    A KÉT MÉRT TERMÉK (kártya 4ea3d5cf, 8a743a38; nautilus mérése 2026-09-08): a Modern Reef Reef Elixir 60 és 120 ml
    leírásának rövid mezője H1-gyel kezdődik, utána öt H3 követi, hosszú mezője négy H3. A fejlécek SZERKEZETE a
    2026-09-09-i UNAS-kivonatból (SKU reefelixir60 és reefelixir120), a címek rövidítve. MI PIROSÍT: ha a leírás H1-e a
    lapon marad (két H1), ha a leírás fejlécei sorrendet vesztenek, vagy ha a leírás saját H1-ét a lap saját címe
    elnyeli. A leíráson belüli szintugrás (H2 után H4) ismert és nem hiba: ezen a szinten csak a H1 egyedisége a
    követelmény (acrobot, 2026-11-14).
  */
  it("a Reef Elixir leírása H1-gyel kezdődik: a lapon egy H1 marad (a terméknév), a leírás fejlécei egy szinttel lejjebb", () => {
    const leiras =
      "<h1>REEF ELIXIR: THE ULTIMATE CORAL BOOSTER</h1><p>a</p>" +
      [
        "A Reef Elixir legfontosabb előnyei",
        "Fontos használati irányelvek",
        "Kritikus emlékeztetők",
        "Adagolási útmutató",
        "Záró megjegyzések szakembereknek",
      ]
        .map((c) => `<h3>${c}</h3><p>x</p>`)
        .join("")
    const { container } = render(
      <LapVaz
        tartalom={vazTartalom({
          ...(TERMEK as object),
          description: leiras,
        } as never)}
      />,
    )
    const h1 = container.querySelectorAll("h1")
    expect(h1).toHaveLength(1)
    expect(h1[0]?.textContent).toBe(TERMEK_NEVE)
    // a doboz KÖTELEZŐ, tartalék nélkül: ha egyszer átnevezik az osztályt, a teszt pirosodik, és nem esik vissza az egész
    // lapra, ahol a váz saját fejlécei zölden tartanák (barracuda, #773)
    const doboz = container.querySelector(".leiras-tartalom")
    expect(doboz).not.toBeNull()
    const szintek = Array.from(
      doboz!.querySelectorAll("h1,h2,h3,h4,h5,h6"),
      (h) => h.tagName.toLowerCase(),
    )
    // a leírás saját fejléce: a H1 H2 lett, az öt H3 öt H4 (a sorrend megmaradt), és semmi más a dobozban
    expect(szintek).toEqual(["h2", "h4", "h4", "h4", "h4", "h4"])
    cleanup()
  })

  it("a tartalék ugyanazt a nevet mutatja, de nem H1-ként", () => {
    const { container } = render(
      <LapVaz
        tartalom={vazTartalom(
          TERMEK,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          true,
        )}
      />,
    )
    expect(container.querySelectorAll("h1")).toHaveLength(0)
    expect(screen.getByTestId("vaz-termek-nev").textContent).toBe(TERMEK_NEVE)
    cleanup()
  })
})
