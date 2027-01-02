import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { FizetesLap } from "./fizetes-lap"
import KepesTajekoztatoBeagyazas, {
  KEPES_TAJEKOZTATO_SZKRIPT,
} from "./kepes-tajekoztato-beagyazas"
import { KepesTajekoztatoLap } from "./kepes-tajekoztato-lap"
import { LABLEC_MINTA_SZOVEGEK, lablecMinta } from "./minta-allapot"
import { SZALLITASI_MODOK } from "./regi-bolt-szovegek"
import { SzallitasLap, type SzallitasAdatok } from "./szallitas-lap"

afterEach(cleanup)

/**
 * A LABLEC HARMADIK HARMADA SAJAT OLDALRA KERULT (commerce-audit-p1). MI
 * PIROSIT: ha a Szallitas oldal elveszti egy mod savjat vagy koltseget; ha a
 * Foxpost-leiras linkje (a regi oldal "itt" linkje) elesik; ha a Fizetes oldalrol
 * kiesik egy mod, vagy a SimplePay-sor visszakerul; ha az oldalak a regi bolt
 * hosztjara mutatnak; ha a Kepes tajekoztato beagyazasa mas attributumokkal ul a
 * lapra, mint a regi oldalon (`id`, `data-id`, `data-type`), vagy kikapcsolva
 * mégis hivast tesz a Fogyasztobarat fele.
 */
/** The shop's answer with everything switched on and today's fees (2026-12-28): the page must read exactly as the typed one did. */
const SZALLITAS: SzallitasAdatok = {
  sorok: [
    { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
    { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
    { role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null },
  ],
  modok: [
    "PICKUP",
    "GLS_HOME",
    "GLS_POINT",
    "GLS_HEAVY_HOME",
    "GLS_HEAVY_POINT",
    "FOXPOST",
  ],
}
/** The numbers come with a no-break space; the sentences are compared as read. */
const olvasva = (e: Element | null | undefined) =>
  (e?.textContent ?? "").replace(/\u00a0/g, " ")

describe("a Szállítás oldal", () => {
  it("mind a hat szállítási módot mutatja a regi oldal nevevel", () => {
    render(<SzallitasLap cim="Szállítás" adatok={SZALLITAS} />)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Szállítás",
    )
    const nevek = screen
      .getAllByTestId("szallitasi-mod")
      .map((li) => li.querySelector("h3")?.textContent)
    expect(nevek).toEqual([
      "Személyes átvétel az üzletünkben",
      "GLS házhozszállítás",
      "Átvétel a GLS csomagponton",
      "Nehéz áru házhozszállítása GLS futárszolgálattal",
      "Nehéz áru GLS csomagpontra szállítása",
      "Foxpost csomagautomaták",
    ])
  })

  it("a sávos módoknál a megrendelés végösszege szerinti sávokat és az ingyenes sávot mutatja", () => {
    render(<SzallitasLap cim="Szállítás" adatok={SZALLITAS} />)
    const foxpost = screen.getAllByTestId("szallitasi-mod")[5]
    const sorok = Array.from(foxpost.querySelectorAll("tbody tr")).map((tr) =>
      Array.from(tr.querySelectorAll("td")).map((td) => olvasva(td)),
    )
    expect(sorok).toEqual([
      ["0 Ft", "29 999 Ft", "1 150 Ft"],
      ["30 000 Ft", "", "ingyenes"],
    ])
    const gls = screen.getAllByTestId("szallitasi-mod")[1]
    expect(
      Array.from(gls.querySelectorAll("tbody tr")).map((tr) =>
        Array.from(tr.querySelectorAll("td")).map((td) => olvasva(td)),
      ),
    ).toEqual([
      ["0 Ft", "49 999 Ft", "3 500 Ft"],
      ["50 000 Ft", "", "ingyenes"],
    ])
  })

  it("az egyetlen díjú módoknál a díj áll, és a leírás a regi szó szerint", () => {
    render(<SzallitasLap cim="Szállítás" adatok={SZALLITAS} />)
    const mod = screen.getAllByTestId("szallitasi-mod")
    expect(olvasva(mod[0])).toContain("Szállítási költség 0 Ft")
    for (const nehez of [mod[3], mod[4]])
      expect(nehez.textContent).toContain(
        "Nagy súlyú termékek, például 20 kg-os sók szállítási módja.",
      )
    expect(olvasva(mod[3])).toContain("4 500 Ft")
  })

  it("kimondja, hogy élő állat csak személyesen vehető át, és hogy a nehéz áru díja értékhatártól független", () => {
    render(<SzallitasLap cim="Szállítás" adatok={SZALLITAS} />)
    expect(screen.getByTestId("elo-allat").textContent).toBe(
      "Élő állatot csak személyesen, az üzletünkben adunk át.",
    )
    const mod = screen.getAllByTestId("szallitasi-mod")
    for (const nehez of [mod[3], mod[4]])
      expect(olvasva(nehez)).toContain(
        "Szállítási költség 4 500 Ft, értékhatártól függetlenül",
      )
    // the pickup costs nothing and has no threshold to speak of
    expect(olvasva(mod[0])).not.toContain("értékhatártól")
  })

  it("a Foxpost-leírás végén a regi oldal 'itt' linkje áll", () => {
    render(<SzallitasLap cim="Szállítás" adatok={SZALLITAS} />)
    const link = screen
      .getAllByTestId("szallitasi-mod")[5]
      .querySelector("a") as HTMLAnchorElement
    expect(link.textContent).toBe("itt")
    expect(link.getAttribute("href")).toBe(
      "https://www.foxpost.hu/csomagautomatak",
    )
    expect(link.getAttribute("rel")).toContain("noopener")
  })

  /*
    WHAT IS SWITCHED OFF IS NOT ADVERTISED, AND A CHANGED FEE IS THE PAGE'S FEE (2026-12-28). WHAT TURNS THIS RED: a mode the checkout does not list still on the page;
    the GLS courier gone with the GLS point; a typed amount left behind; a mode without a price shown; amounts invented when the shop does not answer.
  */
  const nevek = () =>
    screen
      .queryAllByTestId("szallitasi-mod")
      .map((li) => li.querySelector("h3")?.textContent)

  it("a kikapcsolt módok nem állnak a lapon, a többi igen", () => {
    render(
      <SzallitasLap
        cim="Szállítás"
        adatok={{
          sorok: SZALLITAS.sorok.filter((s) => s.role !== "FOXPOST"),
          modok: SZALLITAS.modok!.filter(
            (m) => m !== "FOXPOST" && m !== "GLS_POINT",
          ),
        }}
      />,
    )
    expect(nevek()).toEqual([
      "Személyes átvétel az üzletünkben",
      "GLS házhozszállítás",
      "Nehéz áru házhozszállítása GLS futárszolgálattal",
      "Nehéz áru GLS csomagpontra szállítása",
    ])
  })

  it("a bolt beállításában átírt díj és határ áll a lapon", () => {
    const { container } = render(
      <SzallitasLap
        cim="Szállítás"
        adatok={{
          ...SZALLITAS,
          sorok: [
            { role: "GLS_NORMAL", amount_huf: 3990, free_from_huf: 60000 },
            { role: "FOXPOST", amount_huf: 1290, free_from_huf: null },
            { role: "GLS_HEAVY", amount_huf: 5500, free_from_huf: null },
          ],
        }}
      />,
    )
    const lap = olvasva(container)
    for (const uj of ["3 990 Ft", "59 999 Ft", "60 000 Ft", "1 290 Ft"])
      expect(lap).toContain(uj)
    for (const regi of ["3 500", "50 000", "1 150", "30 000", "4 500"])
      expect(lap).not.toContain(regi)
  })

  it("a régi háttér válaszánál (nincs módlista) a díjsor dönt; díj nélkül a mód nem áll a lapon", () => {
    render(
      <SzallitasLap
        cim="Szállítás"
        adatok={{ sorok: [SZALLITAS.sorok[0]], modok: null }}
      />,
    )
    expect(nevek()).toEqual([
      "Személyes átvétel az üzletünkben",
      "GLS házhozszállítás",
      "Átvétel a GLS csomagponton",
    ])
  })

  it("a bolt válasza nélkül a nevek állnak, futárdíj nem", () => {
    const { container } = render(<SzallitasLap cim="Szállítás" />)
    expect(nevek()).toHaveLength(8)
    expect(olvasva(container).match(/\d Ft/g)).toEqual(["0 Ft"])
  })

  it("nem mutat a régi bolt hosztjára", () => {
    const { container } = render(
      <SzallitasLap cim="Szállítás" adatok={SZALLITAS} />,
    )
    expect(container.innerHTML).not.toContain("shop.acropora.hu")
    expect(JSON.stringify(SZALLITASI_MODOK)).not.toContain("shop.acropora.hu")
  })
})

const ADATOK = {
  normal: [
    { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
    { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
  ],
  nehez: [{ role: "GLS_HEAVY", amount_huf: 4500, free_from_huf: null }],
  utanvetDijHuf: 450,
  fizetes: {
    PICKUP: ["ONLINE_CARD", "PAY_AT_STORE", "BANK_TRANSFER"],
    GLS_NORMAL: ["ONLINE_CARD", "COD", "BANK_TRANSFER"],
    FOXPOST: ["ONLINE_CARD", "COD", "BANK_TRANSFER"],
    GLS_HEAVY: ["ONLINE_CARD", "COD", "BANK_TRANSFER"],
  },
} as never

const tiszta = (e: Element | null | undefined) =>
  (e?.textContent ?? "").replace(/\s/g, "")

/**
 * A FIZETES OLDAL A MOSTANI BEALLITASOKBOL (szoveg-javaslat, 2026-12-14; acrobot 71864). MI PIROSIT: ha egy atveteli mod fizetesi modjai elternenek a `shipping_payment_rule` kiindulo soraitol (bolti atvetel: kartya, uzlet, utalas, utanvet NINCS;
 * a futaros modok: kartya, utanvet, utalas); ha a dijak nem a beallitasbol jonnek (kitalalt felar): a szallitasi dij, az ingyenes hatar es az utanvet felara; ha adat nelkul (a valasz hianyzik) mégis szam allna az oldalon; ha a SimplePay visszakerul;
 * ha a regi bolt hosztjara mutatna; ha a vegyes kosar mondata elveszne; ha a jovahagyasig nem allna rajta a mintajelzo.
 */
describe("a Fizetés oldal", () => {
  it("minden átvételi módnál a kiinduló szabályok szerinti fizetési módokat mutatja: a boltiban nincs utánvét, a futárosokban van", () => {
    render(<FizetesLap cim="Fizetés" adatok={ADATOK} />)
    const sor = (szerep: string) =>
      tiszta(
        document.querySelector(
          `[data-szerep="${szerep}"] [data-testid="fizetesi-modok-sor"]`,
        ),
      )
    expect(sor("PICKUP")).toBe(
      "Fizetés:Bankkártyaonline,Fizetésazüzletben,Előreutalás",
    )
    for (const futaros of ["GLS_NORMAL", "FOXPOST", "GLS_HEAVY"])
      expect(sor(futaros)).toBe("Fizetés:Bankkártyaonline,Utánvét,Előreutalás")
  })

  it("a fizetési módok a SZABÁLYTÁBLA mostani soraiból jönnek: ha az Admin kivesz egy módot, az oldal is kihagyja (nincs begépelt lista)", () => {
    const tabla = {
      PICKUP: ["ONLINE_CARD", "PAY_AT_STORE", "BANK_TRANSFER"],
      GLS_NORMAL: ["ONLINE_CARD", "COD", "BANK_TRANSFER"],
      FOXPOST: ["ONLINE_CARD", "BANK_TRANSFER"],
      // the Admin took cash on delivery out of the heavy goods, and put the bank transfer first
      GLS_HEAVY: ["BANK_TRANSFER", "ONLINE_CARD"],
    }
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={{ ...(ADATOK as object), fizetes: tabla } as never}
      />,
    )
    const sor = (szerep: string) =>
      tiszta(
        document.querySelector(
          `[data-szerep="${szerep}"] [data-testid="fizetesi-modok-sor"]`,
        ),
      )
    expect(sor("FOXPOST")).toBe("Fizetés:Bankkártyaonline,Előreutalás")
    expect(sor("GLS_HEAVY")).toBe("Fizetés:Előreutalás,Bankkártyaonline")
    expect(sor("GLS_NORMAL")).toBe(
      "Fizetés:Bankkártyaonline,Utánvét,Előreutalás",
    )
  })

  it("ha egyetlen átvételi módon sincs utánvét a táblában, az utánvét leírása és felára sem áll az oldalon", () => {
    const tabla = {
      PICKUP: ["ONLINE_CARD"],
      GLS_NORMAL: ["ONLINE_CARD", "BANK_TRANSFER"],
      FOXPOST: ["ONLINE_CARD"],
      GLS_HEAVY: ["ONLINE_CARD"],
    }
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={{ ...(ADATOK as object), fizetes: tabla } as never}
      />,
    )
    expect(
      screen
        .getAllByTestId("fizetesi-mod")
        .map((li) => li.querySelector("p")?.textContent),
    ).toEqual(["Bankkártya online", "Előre utalás"])
    expect(screen.queryByTestId("utanvet-felar")).toBeNull()
  })

  it("a szállítási díjak, az ingyenes határ és az utánvét felára a bolt beállításaiból jönnek, számot nem ír magától", () => {
    render(<FizetesLap cim="Fizetés" adatok={ADATOK} />)
    const dij = (szerep: string) =>
      tiszta(
        document.querySelector(
          `[data-szerep="${szerep}"] [data-testid="szallitasi-dij"]`,
        ),
      )
    expect(dij("PICKUP")).toBe("Szállításidíj:ingyenes")
    expect(dij("GLS_NORMAL")).toBe("Szállításidíj:3500Ft,ingyenes50000Ft-tól")
    expect(dij("FOXPOST")).toBe("Szállításidíj:1150Ft,ingyenes30000Ft-tól")
    expect(dij("GLS_HEAVY")).toBe("Szállításidíj:4500Ft")
    expect(tiszta(screen.getByTestId("utanvet-felar"))).toBe(
      "Azutánvétfelárarendelésenként450Ft.",
    )
  })

  it("a szabálytábla válasza nélkül (de díjakkal) egyetlen fizetési mód sem áll az oldalon: nem ismétel emlékezetből", () => {
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={{ ...(ADATOK as object), fizetes: null } as never}
      />,
    )
    expect(screen.queryAllByTestId("fizetesi-modok-sor")).toHaveLength(0)
    expect(screen.queryAllByTestId("fizetesi-mod")).toHaveLength(0)
    expect(screen.getAllByTestId("atveteli-mod")).toHaveLength(4)
  })

  /*
    A MOD CSAK AKKOR LATSZIK, HA A BOLT KINALJA (V1 K1 technikai fele, 2026-12-21). MI PIROSIT: ha egy mod, amit a /store/shipping-lines sorai nem tartalmaznak (kikapcsolt Foxpost), tovabb szerepel az oldalon es igerne a fizetesi modjait; ha a bolti atvetel (nincs sora) eltunne; ha egy hianyzo osztaly-valasz
    minden modot elvinne a mai nevlista helyett; ha egy nev nelkuli szerep (MPL) kirajzolodna, vagy a leirasok olyan fizetesi modot is hoznanak, amit csak egy eltuntetett mod kinalt.
  */
  it("a nem kínált mód nem áll az oldalon: ha a Foxpost nincs a sorok között, sem a neve, sem az utánvétje, sem a díja nem", () => {
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={
          {
            ...(ADATOK as object),
            normal: [
              { role: "GLS_NORMAL", amount_huf: 3500, free_from_huf: 50000 },
            ],
          } as never
        }
      />,
    )
    expect(document.querySelector('[data-szerep="FOXPOST"]')).toBeNull()
    for (const szerep of ["PICKUP", "GLS_NORMAL", "GLS_HEAVY"])
      expect(document.querySelector(`[data-szerep="${szerep}"]`)).not.toBeNull()
    expect(screen.getAllByTestId("atveteli-mod")).toHaveLength(3)
  })

  it("a bolti átvétel mindig áll (nincs sora), a futáros módok a sorok szerint: üres lista csak a boltit hagyja", () => {
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={{ ...(ADATOK as object), normal: [], nehez: [] } as never}
      />,
    )
    expect(
      screen
        .getAllByTestId("atveteli-mod")
        .map((e) => e.getAttribute("data-szerep")),
    ).toEqual(["PICKUP"])
  })

  it("az egyik osztály válasza nélkül annak a módjai a mai szerint maradnak, a másik osztály sorai szerint szűr", () => {
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={
          {
            ...(ADATOK as object),
            nehez: null,
            normal: [
              { role: "FOXPOST", amount_huf: 1150, free_from_huf: 30000 },
            ],
          } as never
        }
      />,
    )
    expect(
      screen
        .getAllByTestId("atveteli-mod")
        .map((e) => e.getAttribute("data-szerep")),
    ).toEqual(["PICKUP", "FOXPOST", "GLS_HEAVY"])
  })

  it("egy nevet nem viselő szerep (a zárt MPL automata) a sorok között sem rajzolódik ki: nincs jóváhagyott név, a helyőrző ár sem kerül az oldalra", () => {
    const { container } = render(
      <FizetesLap
        cim="Fizetés"
        adatok={
          {
            ...(ADATOK as object),
            normal: [
              ...(ADATOK as { normal: unknown[] }).normal,
              { role: "MPL_LOCKER", amount_huf: 9999, free_from_huf: null },
            ],
            fizetes: {
              ...(ADATOK as { fizetes: object }).fizetes,
              MPL_LOCKER: ["ONLINE_CARD", "BANK_TRANSFER"],
            },
          } as never
        }
      />,
    )
    expect(document.querySelector('[data-szerep="MPL_LOCKER"]')).toBeNull()
    expect(container.textContent).not.toMatch(/9\s?999/)
    expect(screen.getAllByTestId("atveteli-mod")).toHaveLength(4)
  })

  it("adat nélkül (a bolt nem válaszolt) egyetlen összeg sem áll az oldalon, a módok viszont igen", () => {
    const { container } = render(<FizetesLap cim="Fizetés" adatok={null} />)
    expect(container.textContent).not.toMatch(/\d\s?Ft/)
    expect(screen.queryByTestId("utanvet-felar")).toBeNull()
    expect(screen.getAllByTestId("atveteli-mod")).toHaveLength(6)
    // the pickup is free by its nature, the carriers' fee lines are missing, not invented
    expect(
      document.querySelector(
        '[data-szerep="GLS_NORMAL"] [data-testid="szallitasi-dij"]',
      ),
    ).toBeNull()
  })

  it("a nulla utánvét-felár nem szerepel mondatként", () => {
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={{ ...(ADATOK as object), utanvetDijHuf: 0 } as never}
      />,
    )
    expect(screen.queryByTestId("utanvet-felar")).toBeNull()
  })

  it("a négy fizetési mód leírása, a vegyes kosár mondata, és sem SimplePay, sem a régi bolt hosztja", () => {
    const { container } = render(<FizetesLap cim="Fizetés" adatok={ADATOK} />)
    expect(
      screen
        .getAllByTestId("fizetesi-mod")
        .map((li) => li.querySelector("p")?.textContent),
    ).toEqual([
      "Bankkártya online",
      "Fizetés az üzletben",
      "Előre utalás",
      "Utánvét",
    ])
    expect(screen.getByTestId("vegyes-kosar").textContent).toContain(
      "két rendelés lesz belőle",
    )
    expect(container.textContent?.toLowerCase()).not.toContain("simplepay")
    expect(container.innerHTML).not.toContain("shop.acropora.hu")
    expect(container.querySelector("a")).toBeNull()
  })
})

describe("a nem egyeztetett szövegek jelzője", () => {
  // a customer must never see the label on the payment page (card 86ebd7ec)
  it("a Fizetés oldal lekerült a listáról: nincs jelzője, és nincs a kapu listáján", () => {
    const { container } = render(<FizetesLap cim="Fizetés" adatok={null} />)
    expect(screen.getByTestId("fizetes")).toBeDefined()
    expect(container.querySelector('[data-testid="minta-jelzo"]')).toBeNull()
    expect(container.textContent).not.toContain("Minta adat")
    expect(lablecMinta("fizetes")).toBeUndefined()
  })

  // Balázs, 2026-10-28: a küszöbök szolgáltatónként, az árak egyeznek a lappal
  it("a Szállítás oldal egyeztetve van: nincs jelzője, és nincs a kapu listáján", () => {
    const { container } = render(<SzallitasLap cim="Szállítás" />)
    expect(container.querySelector('[data-testid="minta-jelzo"]')).toBeNull()
    expect(lablecMinta("szallitas")).toBeUndefined()
  })

  it("a jelzők száma a kapu számával egyezik: nincs jelző a kapu nélkül, sem kapu jelző nélkül", () => {
    const { container } = render(
      <>
        <SzallitasLap cim="Szállítás" />
        <FizetesLap cim="Fizetés" />
      </>,
    )
    expect(
      container.querySelectorAll('[data-testid="minta-jelzo"]'),
    ).toHaveLength(LABLEC_MINTA_SZOVEGEK.length)
  })

  it("a Képes tájékoztató nem visel jelzőt: a tartalmat a Fogyasztóbarát adja", () => {
    const { container } = render(<KepesTajekoztatoLap cim="Képes" />)
    expect(container.querySelector('[data-testid="minta-jelzo"]')).toBeNull()
  })
})

describe("a Képes vásárlói tájékoztató beágyazása", () => {
  it("bekapcsolva ugyanazt a szkriptet teszi a dobozba, mint a regi oldal", () => {
    render(<KepesTajekoztatoBeagyazas bekapcsolva azonosito="TESZTID1" />)
    const doboz = screen.getByTestId("kepes-tajekoztato-doboz")
    const szkript = doboz.querySelector("script") as HTMLScriptElement
    expect(szkript).not.toBeNull()
    expect(szkript.id).toBe("fbarat-embed")
    expect(szkript.getAttribute("src")).toBe(KEPES_TAJEKOZTATO_SZKRIPT)
    expect(KEPES_TAJEKOZTATO_SZKRIPT).toBe(
      "https://admin.fogyasztobarat.hu/e-api.js",
    )
    expect(szkript.getAttribute("data-id")).toBe("TESZTID1")
    expect(szkript.getAttribute("data-type")).toBe("def")
  })

  it("kikapcsolva nem kerül szkript a lapra, a jogi lapokkal azonos szöveg áll", () => {
    const { container } = render(
      <KepesTajekoztatoBeagyazas bekapcsolva={false} />,
    )
    expect(container.querySelector("script")).toBeNull()
    expect(document.querySelector("script#fbarat-embed")).toBeNull()
    expect(screen.getByTestId("kepes-eles-cimen").textContent).toBe(
      "A tájékoztató az éles címen jelenik meg.",
    )
  })

  it("lecsatolva a szkript is eltűnik a dobozból", () => {
    const { unmount } = render(<KepesTajekoztatoBeagyazas bekapcsolva />)
    expect(document.querySelectorAll("script#fbarat-embed")).toHaveLength(1)
    unmount()
    expect(document.querySelectorAll("script#fbarat-embed")).toHaveLength(0)
  })

  it("az oldal címet és dobozt ad", () => {
    render(<KepesTajekoztatoLap cim="Képes vásárlói tájékoztató" />)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Képes vásárlói tájékoztató",
    )
  })
})

/**
 * A VEGYES KOSAR BEKEZDESE A KAPCSOLOTOL FUGG (acrobot 77636): a "kartyaval egy fizetes" mondat csak a hatter igenjere latszik (`vegyesKosarKartya === true`: Stripe, bekapcsolt vegyes-kosar kapcsolo). MI PIROSIT: ha a kartyas mondat
 * hianyzo vagy hamis ertekre is kiirodna; ha igaz ertekre eltunne; ha a kartyas mondat nelkul a bekezdes maradeka (a ket rendeles, az utanvetes mondat) is elvesznene vagy kisbetuvel kezdodne.
 */
describe("a vegyes kosar bekezdese", () => {
  const szoveg = (extra: Record<string, unknown>) => {
    cleanup()
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={{ ...(ADATOK as object), ...extra } as never}
      />,
    )
    return screen.getByTestId("vegyes-kosar").textContent ?? ""
  }

  it("names the one card payment only on the backend's yes", () => {
    expect(szoveg({ vegyesKosarKartya: true })).toBe(
      "Ha a kosarad élő állatot és szállítandó terméket is tartalmaz, két rendelés lesz belőle. Kártyával a két rendelést egy fizetéssel rendezed; utánvétnél a kiszállított rendelést átvételkor, az élő állatot a boltban fizeted.",
    )
  })

  it("without the yes (false, null, absent) it keeps the rest of the approved wording and drops only the card sentence", () => {
    const vart =
      "Ha a kosarad élő állatot és szállítandó terméket is tartalmaz, két rendelés lesz belőle. Utánvétnél a kiszállított rendelést átvételkor, az élő állatot a boltban fizeted."
    for (const extra of [
      { vegyesKosarKartya: false },
      { vegyesKosarKartya: null },
      {},
    ]) {
      const t = szoveg(extra)
      expect(t).toBe(vart)
      expect(t).not.toContain("Kártyával")
    }
  })
})

describe("az MPL a két lapon", () => {
  const sorok = [
    { role: "MPL_HOME" as const, amount_huf: 3500, free_from_huf: null },
    { role: "MPL_POSTAPONT" as const, amount_huf: 2500, free_from_huf: null },
  ]

  it("a Szállítás lap a bolt díjával írja ki a házhozszállítást és a Postapontot", () => {
    render(
      <SzallitasLap
        cim="Szállítás"
        adatok={{
          ...SZALLITAS,
          sorok,
          modok: ["PICKUP", "MPL_HOME", "MPL_POSTAPONT"],
        }}
      />,
    )
    const lap = screen
      .getAllByTestId("szallitasi-mod")
      .map((li) => li.textContent?.replace(/\s/g, " "))
    expect(lap).toHaveLength(3)
    expect(lap[1]).toMatch(/^MPL házhozszállítás.*3 500 Ft/)
    expect(lap[2]).toMatch(/^Átvétel postán vagy MPL Postaponton.*2 500 Ft/)
  })

  it("a kikapcsolt MPL mód a díjsora mellett sem látszik", () => {
    render(
      <SzallitasLap
        cim="Szállítás"
        adatok={{ ...SZALLITAS, sorok, modok: ["PICKUP", "MPL_POSTAPONT"] }}
      />,
    )
    const lap = screen
      .getAllByTestId("szallitasi-mod")
      .map((li) => li.textContent?.replace(/\s/g, " "))
    expect(lap).toHaveLength(2)
    expect(lap.join("|")).not.toContain("MPL házhozszállítás")
  })

  it("a Fizetés lap a szabálytábla szerinti módokat adja mellé: csak kártya, ha csak az van", () => {
    render(
      <FizetesLap
        cim="Fizetés"
        adatok={
          {
            ...(ADATOK as object),
            normal: sorok,
            fizetes: {
              ...(ADATOK as { fizetes: object }).fizetes,
              MPL_HOME: ["ONLINE_CARD"],
              MPL_POSTAPONT: ["ONLINE_CARD"],
            },
          } as never
        }
      />,
    )
    for (const szerep of ["MPL_HOME", "MPL_POSTAPONT"]) {
      const sor = document.querySelector(`[data-szerep="${szerep}"]`)
      expect(sor?.textContent).toMatch(/kártya/i)
      expect(sor?.textContent).not.toMatch(/utánvét|átutalás|előre utalás/i)
    }
  })
})
