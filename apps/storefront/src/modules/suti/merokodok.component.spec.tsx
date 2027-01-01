import { act, cleanup, render } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

let utvonal = "/hu"
vi.mock("next/navigation", () => ({
  usePathname: () => utvonal,
}))

import {
  SUTI_DONTES_ESEMENY,
  SUTI_HOZZAJARULAS_VERZIO,
  SUTI_NEV,
  sutiSor,
} from "@lib/util/suti-hozzajarulas"

import {
  merokodEsemeny,
  type MerokodEsemeny,
} from "@lib/util/merokod-esemenyek"

import { ujDokumentumKell } from "@lib/util/kulso-szkript"

import Merokodok from "./merokodok"

/**
 * A MEROKODOK KOMPONENSE (kartya dc8cabd2). MI PIROSIT: azonosito vagy dontes nelkul barmi betoltodik (script, gtag-hivas, fbq);
 * a Statisztika a Marketing eszkozet tolti vagy forditva; a lap megnyitasa a dontes elott hiv; a hozzajarulas megadasa nem
 * indit; a VISSZAVONAS nem torli a sutiket (a Statisztikaé a Marketingeket sem), nem allitja le az esemenyeket, vagy a pixelnek
 * nem mond revoke-ot; a rendeles/fiok lapjarol esemeny megy, vagy a mero script az igazi cimet (token) latja; egy lap
 * ketszer kap oldalmegtekintest; a lapvaltas nem kap.
 */
const JO = {
  ga4: "G-ABCDE12345",
  ads: "AW-123456789",
  meta: "1234567890123456",
}

const gtag = vi.fn()
const fbq = vi.fn()
const scriptek: string[] = []
let scriptSpy: ReturnType<typeof vi.spyOn>

const dontes = (statisztika: boolean, marketing: boolean) => {
  document.cookie = sutiSor(
    {
      verzio: SUTI_HOZZAJARULAS_VERZIO,
      idopont: "2026-11-19T00:00:00.000Z",
      statisztika,
      marketing,
    },
    false,
  )
}
const valtozas = () =>
  act(() => {
    window.dispatchEvent(new CustomEvent(SUTI_DONTES_ESEMENY))
  })
const torolMindent = () => {
  for (const sor of document.cookie.split(";")) {
    const nev = sor.split("=")[0]!.trim()
    if (nev) document.cookie = `${nev}=; Path=/; Max-Age=0`
  }
}

beforeEach(() => {
  torolMindent()
  utvonal = "/hu"
  gtag.mockReset()
  fbq.mockReset()
  scriptek.length = 0
  ;(window as { gtag?: unknown }).gtag = gtag
  delete (window as { fbq?: unknown }).fbq
  delete (window as { _fbq?: unknown })._fbq
  // a script-beillesztes megfigyelve: egyetlen valodi kulso kerest sem inditunk
  scriptSpy = vi.spyOn(document.head, "appendChild").mockImplementation(((
    elem: Node,
  ) => {
    scriptek.push((elem as HTMLScriptElement).src)
    return elem
  }) as never)
})
const referrerBe = (ertek: string) =>
  Object.defineProperty(document, "referrer", {
    value: ertek,
    configurable: true,
  })
afterEach(() => {
  cleanup()
  referrerBe("")
  window.history.pushState({}, "", "/")
  scriptSpy.mockRestore()
  torolMindent()
  delete (window as { fbq?: unknown }).fbq
  delete (window as { __acrKulsoSzkript?: unknown }).__acrKulsoSzkript
})

const esemenyek = (nev: string) => gtag.mock.calls.filter((h) => h[0] === nev)

describe("amig nincs azonosito vagy dontes: semmi", () => {
  it("azonosito nelkul a legteljesebb dontes mellett sem tolt, es nem hivja a gtag-ot", () => {
    dontes(true, true)
    render(<Merokodok ga4={null} ads={null} meta={null} />)
    expect(scriptek).toEqual([])
    expect(gtag).not.toHaveBeenCalled()
  })

  it("dontes nelkul (nincs suti, vagy nem a mai verzio) azonositokkal sem tolt", () => {
    render(<Merokodok {...JO} />)
    expect(scriptek).toEqual([])
    expect(gtag).not.toHaveBeenCalled()
    document.cookie = `${SUTI_NEV}=${encodeURIComponent(JSON.stringify({ v: "regi", t: "x", s: 1, m: 1 }))}; Path=/`
    cleanup()
    render(<Merokodok {...JO} />)
    expect(scriptek).toEqual([])
    expect(gtag).not.toHaveBeenCalled()
  })

  it("a ketto 'nem' valasz sem tolt", () => {
    dontes(false, false)
    render(<Merokodok {...JO} />)
    expect(scriptek).toEqual([])
    expect(gtag).not.toHaveBeenCalled()
  })
})

describe("zart lapon (penztar, fiok, jelszo, levelbol nyilo lap) semmi", () => {
  it.each([
    "/hu/checkout",
    "/hu/account",
    "/hu/uj-jelszo",
    "/hu/elfelejtett-jelszo",
    "/hu/rendeles-fizetese/titkos-token-123",
    "/hu/hirlevel/megerosites",
  ])("%s: teljes hozzajarulassal sincs betoltes es hivas", (lap) => {
    dontes(true, true)
    utvonal = lap
    render(<Merokodok {...JO} />)
    expect(scriptek).toEqual([])
    expect(gtag).not.toHaveBeenCalled()
    expect((window as { fbq?: unknown }).fbq).toBeUndefined()
    expect(ujDokumentumKell("/hu/checkout")).toBe(false)
  })

  it("nyitott lapra lepve toltodik be, es a dokumentumrol ettol tudni, hogy fut benne", () => {
    dontes(true, true)
    utvonal = "/hu/checkout"
    const { rerender } = render(<Merokodok {...JO} />)
    utvonal = "/hu/order/order_1/confirmed"
    rerender(<Merokodok {...JO} />)
    expect(scriptek).toHaveLength(2)
    expect(ujDokumentumKell("/hu/checkout")).toBe(true)
  })

  it.each([
    [true, false],
    [false, true],
  ])("statisztika %s, marketing %s: egy eszkoz is jelzi", (s, m) => {
    dontes(s, m)
    utvonal = "/hu/store"
    render(<Merokodok {...JO} ads={null} />)
    expect(scriptek).toHaveLength(1)
    expect(ujDokumentumKell("/hu/checkout")).toBe(true)
  })

  it("a mar betoltott eszkoz a zart laprol nem kap oldalmegtekintest", () => {
    dontes(true, false)
    utvonal = "/hu/store"
    const { rerender } = render(<Merokodok {...JO} />)
    expect(esemenyek("event")).toHaveLength(1)
    utvonal = "/hu/checkout"
    rerender(<Merokodok {...JO} />)
    expect(esemenyek("event")).toHaveLength(1)
  })
})

describe("a kategoriak kulon engednek", () => {
  it("csak Statisztika: a GA4 tolt es konfiguralodik, az Ads es a pixel nem", () => {
    dontes(true, false)
    render(<Merokodok {...JO} />)
    expect(scriptek).toEqual([
      "https://www.googletagmanager.com/gtag/js?id=G-ABCDE12345",
    ])
    expect(esemenyek("config").map((h) => h[1])).toEqual(["G-ABCDE12345"])
    expect(esemenyek("config")[0]![2]).toEqual({ send_page_view: false })
    expect((window as { fbq?: unknown }).fbq).toBeUndefined()
    expect(esemenyek("event")[0]![2].send_to).toEqual(["G-ABCDE12345"])
  })

  it("csak Marketing: az Ads es a pixel tolt, a GA4 nem; a pixel automatikus esemenyei kikapcsolva", () => {
    dontes(false, true)
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    expect(scriptek).toEqual([
      "https://www.googletagmanager.com/gtag/js?id=AW-123456789",
      "https://connect.facebook.net/en_US/fbevents.js",
    ])
    expect(esemenyek("config").map((h) => h[1])).toEqual(["AW-123456789"])
    expect(fbq.mock.calls).toEqual([
      ["consent", "grant"],
      ["set", "autoConfig", false, "1234567890123456"],
      ["init", "1234567890123456"],
      ["track", "PageView"],
    ])
  })
})

describe("a hozzajarulas valtozasa", () => {
  it("megadas utan toltodik (a lap megnyitasakor nem), es egyszer", () => {
    render(<Merokodok {...JO} />)
    expect(scriptek).toEqual([])
    dontes(true, false)
    valtozas()
    expect(scriptek).toHaveLength(1)
    valtozas()
    expect(scriptek).toHaveLength(1)
    expect(esemenyek("config")).toHaveLength(1)
  })

  it("visszavonas: a kategoria sutijei torlodnek (a masiké nem), a pixel revoke-ot kap, es nincs tobb esemeny", () => {
    dontes(true, true)
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    document.cookie = "_ga=GA1.2.3; Path=/"
    document.cookie = "_gid=x; Path=/"
    document.cookie = "_fbp=fb.1; Path=/"
    document.cookie = "_gcl_au=1; Path=/"
    document.cookie = "_medusa_cart_id=cart; Path=/"
    gtag.mockClear()
    fbq.mockClear()

    // a Marketing vissza, a Statisztika marad
    dontes(true, false)
    valtozas()
    expect(document.cookie).not.toContain("_fbp")
    expect(document.cookie).not.toContain("_gcl_au")
    expect(document.cookie).toContain("_ga=")
    expect(document.cookie).toContain("_medusa_cart_id")
    expect(fbq).toHaveBeenCalledWith("consent", "revoke")

    // a Statisztika is vissza
    dontes(false, false)
    valtozas()
    expect(document.cookie).not.toContain("_ga=")
    expect(document.cookie).not.toContain("_gid")
    expect(document.cookie).toContain("_medusa_cart_id")
    expect(document.cookie).toContain(SUTI_NEV)

    // lapvaltas a visszavonas utan: nincs esemeny
    gtag.mockClear()
    fbq.mockClear()
    utvonal = "/hu/store"
    cleanup()
    render(<Merokodok {...JO} />)
    expect(esemenyek("event")).toEqual([])
    expect(fbq).not.toHaveBeenCalledWith("track", "PageView")
  })

  it("a visszavonas a nem betoltott lapon is torli a korabbi lapról maradt sutiket", () => {
    document.cookie = "_ga=GA1.2.3; Path=/"
    document.cookie = "_fbp=fb.1; Path=/"
    render(<Merokodok {...JO} />)
    dontes(false, false)
    valtozas()
    expect(document.cookie).not.toContain("_ga=")
    expect(document.cookie).not.toContain("_fbp")
  })

  it("megadas, visszavonas, ujra megadas: a pixel consent-je ujra enged, az init nem ismetlodik", () => {
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    dontes(false, true)
    valtozas()
    dontes(false, false)
    valtozas()
    dontes(false, true)
    valtozas()
    const hivasok = fbq.mock.calls.map((h) => h.slice(0, 2).join(":"))
    expect(hivasok.filter((h) => h === "init:1234567890123456")).toHaveLength(1)
    expect(hivasok.filter((h) => h === "consent:grant")).toHaveLength(2)
    expect(hivasok.filter((h) => h === "consent:revoke")).toHaveLength(1)
  })
})

describe("az oldalmegtekintes", () => {
  it("lapvaltasonkent egyszer, ujrarajzolasra nem ismetlodik", () => {
    dontes(true, false)
    const { rerender } = render(<Merokodok {...JO} />)
    expect(esemenyek("event")).toHaveLength(1)
    rerender(<Merokodok {...JO} />)
    expect(esemenyek("event")).toHaveLength(1)
    utvonal = "/hu/store"
    rerender(<Merokodok {...JO} />)
    expect(esemenyek("event")).toHaveLength(2)
    expect(esemenyek("event")[1]![2].page_path).toBe("/hu/store")
  })

  it("a rendeles lapjarol nincs esemeny, es a mero script cime altalanos: a token nem jut el hozza", () => {
    dontes(true, true)
    ;(window as { fbq?: unknown }).fbq = fbq
    utvonal = "/hu/order/titkos-token-123/confirmed"
    render(<Merokodok {...JO} />)
    expect(esemenyek("event")).toEqual([])
    expect(fbq).not.toHaveBeenCalledWith("track", "PageView")
    const beallitas = esemenyek("set")
      .map((h) => JSON.stringify(h[1]))
      .join(" ")
    expect(beallitas).toContain("/hu/rendeles")
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titkos-token-123")
  })

  it("eszkozonkent egyszer: a kesobb megadott Marketing a mar latott lapot is megkapja, a GA4 nem kap duplat", () => {
    dontes(true, false)
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    expect(esemenyek("event")).toHaveLength(1)
    expect(esemenyek("event")[0]![2].send_to).toEqual(["G-ABCDE12345"])
    dontes(true, true)
    valtozas()
    const kuldesek = esemenyek("event").map((h) => h[2].send_to)
    expect(kuldesek).toEqual([["G-ABCDE12345"], ["AW-123456789"]])
    expect(fbq.mock.calls.filter((h) => h[1] === "PageView")).toHaveLength(1)
    // ujabb valtozas ugyanazon a lapon: semmi uj, a pixel sem kap duplat
    valtozas()
    expect(esemenyek("event")).toHaveLength(2)
    expect(fbq.mock.calls.filter((h) => h[1] === "PageView")).toHaveLength(1)
  })

  it("visszavonas es ujra megadas ugyanazon a lapon: az oldalmegtekintes ujra kimegy (az eszkoz kozben nem latta)", () => {
    dontes(true, false)
    render(<Merokodok {...JO} />)
    dontes(false, false)
    valtozas()
    dontes(true, false)
    valtozas()
    expect(esemenyek("event")).toHaveLength(2)
  })

  it("a rendeles lapjan a mero script nem kapja az igazi cimet, es az esemeny sem viszi", () => {
    // a bongeszo cime az igazi (benne a token): a komponens ezt SEM adhatja at
    window.history.pushState({}, "", "/hu/order/titkos-token-123/confirmed")
    dontes(true, false)
    utvonal = "/hu/order/titkos-token-123/confirmed"
    render(<Merokodok {...JO} />)
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titkos-token-123")
    expect(JSON.stringify(gtag.mock.calls)).toContain("/hu/rendeles")
    window.history.pushState({}, "", "/")
  })

  it("egy kozonseges lapon a mero script cime az eredet + a latszo utvonal", () => {
    dontes(true, false)
    utvonal = "/hu/store?q=a"
    render(<Merokodok {...JO} />)
    const beallitas = esemenyek("set")[0]![1] as {
      page_location: string
      page_path: string
    }
    expect(beallitas.page_path).toBe("/hu/store")
    expect(beallitas.page_location).toBe(`${window.location.origin}/hu/store`)
  })

  it("a lekerdezes nem megy ki a merofelnek (a bongeszo cimeben benne van, az esemeny es a beallitas nem viszi)", () => {
    window.history.pushState({}, "", "/hu/store?q=titok&token=abc")
    dontes(true, false)
    utvonal = "/hu/store?q=titok&token=abc"
    render(<Merokodok {...JO} />)
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titok")
    const esemeny = esemenyek("event")[0]![2] as {
      page_location: string
      page_path: string
    }
    expect(esemeny.page_path).toBe("/hu/store")
    expect(esemeny.page_location).toBe(`${window.location.origin}/hu/store`)
    window.history.pushState({}, "", "/")
  })
})

describe("amit a merofelek maguk olvasnak: a valodi cim es a referrer", () => {
  const pixelNezetek = () =>
    fbq.mock.calls.filter((h) => h[0] === "track" && h[1] === "PageView")

  it("a Meta pixel nem kap esemenyt tokenes lekerdezesu lapon, a GA4 viszont igen (utvonal-alapon)", () => {
    window.history.pushState({}, "", "/hu/store?token=titok-77")
    ;(window as { fbq?: unknown }).fbq = fbq
    dontes(true, true)
    utvonal = "/hu/store"
    render(<Merokodok {...JO} />)
    expect(pixelNezetek()).toHaveLength(0)
    expect(esemenyek("event").length).toBeGreaterThan(0)
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titok-77")
  })

  it("kampany-parameterrel a pixel megkapja (a hirdetes-hozzarendeleshez kell), keveredve masikkal nem", () => {
    ;(window as { fbq?: unknown }).fbq = fbq
    dontes(true, true)
    window.history.pushState({}, "", "/hu/store?utm_source=fb&fbclid=abc")
    utvonal = "/hu/store"
    render(<Merokodok {...JO} />)
    expect(pixelNezetek()).toHaveLength(1)
    cleanup()
    fbq.mockReset()
    window.history.pushState({}, "", "/hu/store?utm_source=fb&token=titok-77")
    render(<Merokodok {...JO} />)
    expect(pixelNezetek()).toHaveLength(0)
  })

  it("kivonatos cimen a pixel nem kap esemenyt", () => {
    ;(window as { fbq?: unknown }).fbq = fbq
    dontes(true, true)
    window.history.pushState({}, "", "/hu/store#access_token=titok-77")
    utvonal = "/hu/store"
    render(<Merokodok {...JO} />)
    expect(pixelNezetek()).toHaveLength(0)
  })

  it("sajat tokenes lapbol erkezo referrerrel a pixel nem kap esemenyt, idegen referrerrel igen", () => {
    ;(window as { fbq?: unknown }).fbq = fbq
    dontes(true, true)
    utvonal = "/hu/store"
    referrerBe(
      `${window.location.origin}/hu/rendeles-fizetese/titkos-token-123`,
    )
    render(<Merokodok {...JO} />)
    expect(pixelNezetek()).toHaveLength(0)
    cleanup()
    fbq.mockReset()
    referrerBe("https://www.google.com/search?q=korall")
    render(<Merokodok {...JO} />)
    expect(pixelNezetek()).toHaveLength(1)
  })

  it("a GA4 page_referrer az elso lapon a megtisztitott referrer: a tokenes sajat cim altalanos, idegen hoszt csak origin", () => {
    dontes(true, false)
    utvonal = "/hu/store"
    referrerBe(
      `${window.location.origin}/hu/rendeles-fizetese/titkos-token-123`,
    )
    render(<Merokodok {...JO} />)
    expect(esemenyek("event")[0]![2].page_referrer).toBe(
      `${window.location.origin}/hu/rendeles`,
    )
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titkos-token-123")
    cleanup()
    gtag.mockReset()
    referrerBe("https://www.google.com/search?q=titok-kereses")
    render(<Merokodok {...JO} />)
    expect(esemenyek("event")[0]![2].page_referrer).toBe(
      "https://www.google.com",
    )
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titok-kereses")
  })

  it("ures referrernel nincs page_referrer (a mero script a sajat ures ertekebol dolgozik)", () => {
    dontes(true, false)
    utvonal = "/hu/store"
    render(<Merokodok {...JO} />)
    expect("page_referrer" in esemenyek("event")[0]![2]).toBe(false)
  })

  it("lapvaltasnal a page_referrer az elozo lap LATSZO cime: a tokenes rendeles-lapot nem tudja", () => {
    dontes(true, false)
    utvonal = "/hu/rendeles-fizetese/titkos-token-123"
    const { rerender } = render(<Merokodok {...JO} />)
    expect(esemenyek("event")).toEqual([])
    utvonal = "/hu/store"
    rerender(<Merokodok {...JO} />)
    expect(esemenyek("event")[0]![2].page_referrer).toBe(
      `${window.location.origin}/hu/rendeles`,
    )
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titkos-token-123")
    // a mero script automatikus esemenyei is a latszo elozo lapot kapjak (a `set` hordozza)
    expect(esemenyek("set").at(-1)![1].page_referrer).toBe(
      `${window.location.origin}/hu/rendeles`,
    )
    utvonal = "/hu/termek/valami"
    rerender(<Merokodok {...JO} />)
    expect(esemenyek("event")[1]![2].page_referrer).toBe(
      `${window.location.origin}/hu/store`,
    )
  })

  it("a page_location megtartja a kampany-parametereket, a tobbit nem", () => {
    window.history.pushState(
      {},
      "",
      "/hu/store?utm_source=fb&gclid=abc&token=titok-77&q=kereses",
    )
    dontes(true, false)
    utvonal = "/hu/store"
    render(<Merokodok {...JO} />)
    const esemeny = esemenyek("event")[0]![2] as {
      page_location: string
      page_path: string
    }
    expect(esemeny.page_location).toBe(
      `${window.location.origin}/hu/store?utm_source=fb&gclid=abc`,
    )
    expect(esemeny.page_path).toBe("/hu/store")
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("titok-77")
    expect(JSON.stringify(gtag.mock.calls)).not.toContain("kereses")
  })
})

/**
 * AZ E-KERESKEDELMI ESEMENYEK (dc8cabd2 folytatasa; acrobot 71656): UGYANAZON a hozzajarulasi kapun mennek, mint az oldalmegtekintes. MI PIROSIT: ha a dontes elott, a ket "nem" utan,
 * vagy azonosito nelkul BARMI kimenne (gtag-esemeny, fbq-track); ha a Statisztika a pixelnek/Ads-nek, a Marketing a GA4-nek kuldene; ha az Ads mas esemenyt kapna, mint a purchase; ha a pixel
 * `eventID` nelkul kapna az esemenyt, vagy a purchase-e nem a rendelesszam lenne; ha egy rendeles purchase-e ketszer menne (ujratoltes, uj megnyitas); ha a dontes elott jott esemeny a ket
 * "nem" utan, egy kesobbi igen hatasara mégis kimenne; ha a dontes utan nem mennenek ki a dontes elott varakozo esemenyek.
 */
describe("az e-kereskedelmi esemenyek", () => {
  const tetel = {
    id: "SKU-1",
    name: "Reef Salt 4 kg",
    price: 8990,
    quantity: 2,
    category: "Só",
    brand: "Aquaforest",
  }
  const e = (
    nev: MerokodEsemeny["nev"],
    tranzakcio?: string,
  ): MerokodEsemeny => ({
    nev,
    tetelek: [tetel],
    value: 17980,
    ...(tranzakcio ? { tranzakcio } : {}),
  })
  const kuld = (esemeny: MerokodEsemeny) => act(() => merokodEsemeny(esemeny))
  const gaEsemenyek = () =>
    esemenyek("event").filter((h) => h[1] !== "page_view")
  const track = () =>
    fbq.mock.calls.filter((h) => h[0] === "track" && h[1] !== "PageView")
  const bekapcsol = (stat: boolean, mark: boolean) => {
    dontes(stat, mark)
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
  }
  afterEach(() => window.localStorage.removeItem("acr-merokod-elkuldve"))

  it("without a decision, or after two 'no', nothing goes out", () => {
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    kuld(e("view_item"))
    kuld(e("purchase", "1001"))
    expect(gaEsemenyek()).toEqual([])
    expect(track()).toEqual([])
    cleanup()
    dontes(false, false)
    render(<Merokodok {...JO} />)
    kuld(e("add_to_cart"))
    expect(gaEsemenyek()).toEqual([])
    expect(track()).toEqual([])
  })

  it("without an identifier nothing goes out, even with the fullest decision", () => {
    dontes(true, true)
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok ga4={null} ads={null} meta={null} />)
    kuld(e("view_item"))
    expect(gtag).not.toHaveBeenCalled()
    expect(fbq).not.toHaveBeenCalled()
  })

  it("with both consents a view_item goes to GA4 and to the pixel (with an eventID), not to Ads", () => {
    bekapcsol(true, true)
    kuld(e("view_item"))
    const ga = gaEsemenyek()
    expect(ga).toHaveLength(1)
    expect(ga[0]![1]).toBe("view_item")
    expect(ga[0]![2]).toMatchObject({
      currency: "HUF",
      value: 17980,
      send_to: ["G-ABCDE12345"],
      items: [
        {
          item_id: "SKU-1",
          item_name: "Reef Salt 4 kg",
          price: 8990,
          quantity: 2,
        },
      ],
    })
    const t = track()
    expect(t).toHaveLength(1)
    expect(t[0]![1]).toBe("ViewContent")
    expect(t[0]![2]).toMatchObject({
      currency: "HUF",
      value: 17980,
      content_ids: ["SKU-1"],
    })
    expect(t[0]![3].eventID).toMatch(/^view_item-.+/)
  })

  it("add_to_cart and begin_checkout go the same way, each with its own unique eventID", () => {
    bekapcsol(true, true)
    kuld(e("add_to_cart"))
    kuld(e("add_to_cart"))
    kuld(e("begin_checkout"))
    expect(gaEsemenyek().map((h) => h[1])).toEqual([
      "add_to_cart",
      "add_to_cart",
      "begin_checkout",
    ])
    expect(track().map((h) => h[1])).toEqual([
      "AddToCart",
      "AddToCart",
      "InitiateCheckout",
    ])
    const idk = track().map((h) => h[3].eventID)
    expect(new Set(idk).size).toBe(3)
  })

  it("the purchase goes to GA4 with its transaction id, to Ads, and to the pixel with the order number as eventID", () => {
    bekapcsol(true, true)
    kuld(e("purchase", "1234"))
    const ga = gaEsemenyek()
    expect(ga.map((h) => h[2].send_to)).toEqual([
      ["G-ABCDE12345"],
      ["AW-123456789"],
    ])
    for (const h of ga) {
      expect(h[1]).toBe("purchase")
      expect(h[2]).toMatchObject({
        transaction_id: "1234",
        currency: "HUF",
        value: 17980,
      })
    }
    const t = track()
    expect(t).toHaveLength(1)
    expect(t[0]![1]).toBe("Purchase")
    expect(t[0]![3]).toEqual({ eventID: "1234" })
  })

  it("Statistics only: GA4 gets the events, the pixel and Ads get nothing", () => {
    bekapcsol(true, false)
    kuld(e("view_item"))
    kuld(e("purchase", "55"))
    expect(gaEsemenyek().map((h) => [h[1], h[2].send_to])).toEqual([
      ["view_item", ["G-ABCDE12345"]],
      ["purchase", ["G-ABCDE12345"]],
    ])
    expect(track()).toEqual([])
  })

  it("Marketing only: the pixel gets the events and Ads the purchase only, GA4 nothing", () => {
    bekapcsol(false, true)
    kuld(e("view_item"))
    kuld(e("purchase", "56"))
    expect(gaEsemenyek().map((h) => [h[1], h[2].send_to])).toEqual([
      ["purchase", ["AW-123456789"]],
    ])
    expect(track().map((h) => h[1])).toEqual(["ViewContent", "Purchase"])
  })

  it("a purchase goes out once per order, also after a reload", () => {
    bekapcsol(true, true)
    kuld(e("purchase", "777"))
    kuld(e("purchase", "777"))
    expect(
      gaEsemenyek().filter((h) => h[2].send_to[0] === "G-ABCDE12345"),
    ).toHaveLength(1)
    expect(track()).toHaveLength(1)
    cleanup()
    gtag.mockReset()
    fbq.mockReset()
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    kuld(e("purchase", "777"))
    expect(gaEsemenyek()).toEqual([])
    expect(track()).toEqual([])
    kuld(e("purchase", "778"))
    expect(track()).toHaveLength(1)
  })

  it("an event that came before the decision waits and goes out once the consent is given", () => {
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    kuld(e("view_item"))
    expect(gaEsemenyek()).toEqual([])
    dontes(true, true)
    valtozas()
    expect(gaEsemenyek().map((h) => h[1])).toEqual(["view_item"])
    expect(track().map((h) => h[1])).toEqual(["ViewContent"])
  })

  it("an event that waited for a decision is dropped by two 'no', and a later 'yes' does not send it", () => {
    ;(window as { fbq?: unknown }).fbq = fbq
    render(<Merokodok {...JO} />)
    kuld(e("add_to_cart"))
    dontes(false, false)
    valtozas()
    dontes(true, true)
    valtozas()
    expect(gaEsemenyek()).toEqual([])
    expect(track()).toEqual([])
  })

  it("a malformed event is never sent", () => {
    bekapcsol(true, true)
    act(() =>
      window.dispatchEvent(
        new CustomEvent("acropora:merokod", {
          detail: { nev: "purchase", tetelek: [tetel], value: 1 },
        }),
      ),
    )
    act(() =>
      window.dispatchEvent(
        new CustomEvent("acropora:merokod", { detail: { nev: "view_item" } }),
      ),
    )
    expect(gaEsemenyek()).toEqual([])
    expect(track()).toEqual([])
  })
})
