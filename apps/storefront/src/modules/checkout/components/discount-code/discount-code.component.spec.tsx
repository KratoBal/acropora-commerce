import { readFileSync } from "fs"
import { join } from "path"

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const applyPromotions = vi.fn()

vi.mock("@lib/data/cart", () => ({
  applyPromotions: (...args: unknown[]) => applyPromotions(...args),
}))

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
}))

import DiscountCode from "./index"

afterEach(cleanup)
beforeEach(() => {
  applyPromotions.mockReset()
  window.sessionStorage.clear()
})

const kosar = (promotions: unknown[] = []) =>
  ({ id: "cart-1", promotions }) as never

async function kodotKuld(kod = "ERVENYTELEN-TESZT-1234") {
  render(<DiscountCode cart={kosar()} />)
  screen.getByTestId("add-discount-button").click()

  const mezo = await screen.findByTestId("discount-input")
  ;(mezo as HTMLInputElement).value = kod
  // A `form action` FormData-t ad at; a mezo `name="code"` erteke ebbol jon,
  // ezert a beallitas UTAN kuldjuk be az urlapot.
  const urlap = mezo.closest("form") as HTMLFormElement
  urlap.requestSubmit()
}

/**
 * A HIBAUZENET A MUVELET VALASZABOL JON, NEM EGY KIVETELBOL.
 *
 * === A MERT HIBA (b4ea279c) ===
 *
 * Ervenytelen kodra a vevo EZT latta, angolul, a kod-mezo alatt:
 *
 *   "An error occurred in the Server Components render. The specific message is
 *    omitted in production builds to avoid leaking sensitive details..."
 *
 * Merve a kitelepitett lapon (2026-09-14, sajat eszkozzel): a szoveg a
 * `discount-error-message` jelolon BELUL allt -- tehat a komponens sajat
 * hibauzenet-helyerol jott, es nem valahonnan a lap mogul. Ez dontotte el, hogy
 * a hiba a kliens `catch` again van, nem a lap renderelesben.
 *
 * Az ok: a `applyPromotions` SZERVER-MUVELET, es egy szerver-muveletben DOBOTT
 * hiba uzenete a produkcios buildben nem jut el a klienshez -- a Next lecsereli
 * a fenti altalanos szovegre.
 *
 * === AMIT EZ A SPEC MER, ES AMIT NEM ===
 *
 * MERI: hogy a komponens a MUVELET VALASZAT rajzolja ki, es hogy siker eseten
 * nem ir ki semmit.
 *
 * NEM MERI: magat a Next-hatart. Az a produkcios build viselkedese, jsdom alatt
 * nem all elo -- ezert all mellette a kitelepites utani meres a kiszolgalt
 * lapon, ugyanazzal az eszkozzel, amivel a hibat megtalaltam
 * (`agents/murena/scripts/kedvezmenykod-hiba.cjs`).
 */
describe("az érvénytelen kedvezménykód válasza", () => {
  it("a művelet üzenetét írja ki, a saját hibahelyére", async () => {
    applyPromotions.mockResolvedValue({
      ok: false,
      kod: "cartPage.discountInvalid",
    })

    await kodotKuld()

    await waitFor(() => {
      expect(screen.getByTestId("discount-error-message").textContent).toBe(
        "Ez a kedvezménykód nem érvényes. A régi webáruházunk kódjai itt nem használhatók.",
      )
    })
  })

  /**
   * ISMERT POZITIV KONTROLL a lenti tagadashoz: SIKER eseten a hibahely NINCS
   * ott. Enelkul a "nem latszik angol szoveg" allitast egy osszeomlott
   * komponens is kielegitene.
   */
  it("sikeres alkalmazás után nincs hibaüzenet", async () => {
    applyPromotions.mockResolvedValue({ ok: true })

    await kodotKuld("ERVENYES")

    await waitFor(() => expect(applyPromotions).toHaveBeenCalled())
    expect(screen.queryByTestId("discount-error-message")).toBeNull()
  })

  /**
   * ES A LENYEGI TAGADAS: a komponens NEM a kivetel uzenetebol dolgozik.
   *
   * === MIERT A FORRASRA MER, ES NEM VISELKEDESRE ===
   *
   * Elso alakja egy DOBO muveletet allitott elo (`mockRejectedValue`), es azt
   * merte, hogy a hibahelyre semmi nem kerul. Az allitas zold lett -- de a
   * futas EXIT 1-gyel zarult: a komponens (helyesen) nem kapja el a dobast,
   * tehat a rejtett igeret KEZELETLEN marad, es a vitest azt bukasnak veszi.
   *
   * Vagyis a viselkedes-teszt itt magat a mert TULAJDONSAGOT (hogy nincs
   * `catch`) buntette volna. A forras-allitas gyengebb, es ezt kimondom: azt
   * meri, hogy a `catch`-es alak nincs a fajlban, nem azt, hogy a kivetel nem
   * jut el a kepernyore. A ketto kozott az a kulonbseg, hogy ez egy MASIK
   * alakot (peldaul egy `.catch()` lancot) nem venne eszre.
   */
  it("a komponens nem ír kivétel-üzenetet a hibahelyre", () => {
    const kod = readFileSync(join(__dirname, "index.tsx"), "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")

    // ISMERT POZITIV KONTROLL: a fajlt tenyleg beolvastuk, es ez az a komponens.
    expect(kod).toContain("setErrorMessage")
    expect(kod).toContain("applyPromotions")

    expect(kod).not.toMatch(/catch\s*\(/)
    expect(kod).not.toContain("e.message")
  })
})

/**
 * A FELIRAT MAGYARUL, mert a vevo latja. Az eredeti starter angol szovege
 * (`Promotion(s) applied:`) ugyanabban a dobozban allt, mint a javitott
 * hibauzenet -- ket sorral feljebb.
 */
describe("az alkalmazott kedvezmények felirata", () => {
  it("magyarul áll, ha van alkalmazott kód", () => {
    render(
      <DiscountCode
        cart={kosar([{ id: "promo-1", code: "TAVASZ", is_automatic: false }])}
      />,
    )

    expect(screen.getByText("Alkalmazott kedvezmények:")).toBeTruthy()
  })

  /** ISMERT POZITIV KONTROLL: kod nelkul ez a szakasz egyaltalan nincs ott. */
  it("kód nélkül a szakasz nem jelenik meg", () => {
    render(<DiscountCode cart={kosar()} />)

    expect(screen.queryByText("Alkalmazott kedvezmények:")).toBeNull()
  })
})

/**
 * A KEDVEZMENYKOD-LINK A KIRAKAT SAJAT LINK-STILUSAT VISELI (acrobot 49644, a teszt kosaron merve): a Medusa alapertelmezett
 * elenk kekje (`text-ui-fg-interactive`) a kosarban es a penztarban sem a kezdolap szine. A kosar tobbi linkje (`Vasarlas
 * folytatasa`, `Szerkesztes`) `text-acr-ocean underline`. MI PIROSIT: ha a gomb a Medusa kekjere esik vissza.
 */
describe("a kedvezménykód hozzáadása link stílusa", () => {
  it("tintaszínű, vékony szürke aláhúzású link (nem kék), legalább 44 px magas érintési céllal", () => {
    render(<DiscountCode cart={kosar()} />)

    const gomb = screen.getByTestId("add-discount-button").className
    expect(gomb).toContain("text-tk-ink")
    expect(gomb).toContain("decoration-[color:var(--link-underline)]")
    expect(gomb).toContain("min-h-[var(--touch)]")
    expect(gomb).toContain("underline")
    expect(gomb).not.toContain("ui-fg-interactive")
  })
})

/* CSAK AJÁNDÉKKÁRTYA A KOSÁRBAN (fc2b3d19, S4): a kártya-sor nem kedvezményezhető, tehát a kódmező nem áll (egy kód hatás nélkül „sikerülne”). */
describe("a kedvezménykód kártya-kosárnál", () => {
  it("nem áll; árus kosárnál igen", () => {
    const { container } = render(
      <DiscountCode
        cart={
          {
            ...(kosar() as object),
            items: [{ metadata: { acropora_line_item_kind: "gift_card" } }],
          } as never
        }
      />,
    )
    expect(container.innerHTML).toBe("")
    cleanup()
    render(
      <DiscountCode
        cart={{ ...(kosar() as object), items: [{ metadata: {} }] } as never}
      />,
    )
    expect(screen.getByTestId("add-discount-button")).toBeInTheDocument()
  })
})

/**
 * A KÓD MEGJEGYZÉSE ÉS A CSENDES ELDOBÁS (card 2cc0fb18, 4/4). A Medusa a szállítási módra nem szóló kupont hiba nélkül
 * eldobja (mérve a teszt boltban), a siker ezért nem jelenti, hogy a kód a kosáron van. MI PIROSÍT: az eldobott kódról a vevő
 * semmit nem lát; a kód nem jegyződik meg (a pénztár a módváltás után nem tudja újra próbálni); a kosáron maradó kódnál is
 * üzenet jelenik meg; a levett kód a megjegyzésben marad.
 */
describe("a kuponkód megjegyzése", () => {
  it("az eldobott (elfogadva nélkül) kódról szól a vevőnek, és megjegyzi", async () => {
    applyPromotions.mockResolvedValue({ ok: true, elfogadva: [] })
    await kodotKuld("TESZT-FOX")
    expect(
      (await screen.findByTestId("discount-pending-message")).textContent,
    ).toContain("újra megpróbáljuk")
    expect(window.sessionStorage.getItem("acr-kupon-kodok")).toContain(
      "TESZT-FOX",
    )
  })

  it("a kosáron maradt kódról nem szól, de megjegyzi (a módváltás levehetné)", async () => {
    applyPromotions.mockResolvedValue({ ok: true, elfogadva: ["teszt-fox"] })
    await kodotKuld("TESZT-FOX")
    await waitFor(() => expect(applyPromotions).toHaveBeenCalled())
    expect(screen.queryByTestId("discount-pending-message")).toBeNull()
    await waitFor(() =>
      expect(window.sessionStorage.getItem("acr-kupon-kodok")).toContain(
        "TESZT-FOX",
      ),
    )
  })

  it("a szerver válasza nélkül (nincs elfogadva) nem állít semmit a kódról", async () => {
    applyPromotions.mockResolvedValue({ ok: true })
    await kodotKuld("TESZT-FOX")
    await waitFor(() => expect(applyPromotions).toHaveBeenCalled())
    expect(screen.queryByTestId("discount-pending-message")).toBeNull()
  })

  it("az elutasított (hibás) kód nem jegyződik meg", async () => {
    applyPromotions.mockResolvedValue({
      ok: false,
      kod: "cartPage.discountInvalid",
    })
    await kodotKuld("HIBAS")
    await screen.findByText(
      "Ez a kedvezménykód nem érvényes. A régi webáruházunk kódjai itt nem használhatók.",
    )
    expect(window.sessionStorage.getItem("acr-kupon-kodok")).toBeNull()
  })

  it("a levett kódot elfelejti", async () => {
    window.sessionStorage.setItem(
      "acr-kupon-kodok",
      JSON.stringify({ kosar: "cart-1", kodok: ["TESZT-FOX"] }),
    )
    applyPromotions.mockResolvedValue({ ok: true, elfogadva: [] })
    render(
      <DiscountCode
        cart={kosar([{ id: "p1", code: "TESZT-FOX", is_automatic: false }])}
      />,
    )
    screen.getByTestId("remove-discount-button").click()
    await waitFor(() => expect(applyPromotions).toHaveBeenCalledWith([]))
    expect(
      JSON.parse(window.sessionStorage.getItem("acr-kupon-kodok") ?? "{}")
        .kodok,
    ).toEqual([])
  })
})

/** MI PIROSÍT: a kisbetűvel beírt jó kód „nem érvényes" (mérve a teszt boltban 2026-12-25-én; az OS nagybetűvel veszi fel). */
describe("a kisbetűvel beírt kód", () => {
  it("az elutasítás után nagybetűvel megy újra, és nem marad hiba a lapon", async () => {
    applyPromotions.mockImplementation(async (codes: string[]) =>
      codes.includes("NYAR-10")
        ? { ok: true, elfogadva: ["NYAR-10"] }
        : { ok: false, kod: "cartPage.discountInvalid" },
    )

    await kodotKuld(" nyar-10 ")

    await waitFor(() => expect(applyPromotions).toHaveBeenCalledTimes(2))
    expect(applyPromotions.mock.calls.map((c) => c[0])).toEqual([
      ["nyar-10"],
      ["NYAR-10"],
    ])
    expect(screen.queryByTestId("discount-error-message")).toBeNull()
  })

  it("ha a webshop nem érhető el, nem próbálja újra", async () => {
    applyPromotions.mockResolvedValue({
      ok: false,
      kod: "cartPage.discountUnavailable",
    })

    await kodotKuld("nyar-10")

    await waitFor(() =>
      expect(screen.getByTestId("discount-error-message")).toBeTruthy(),
    )
    expect(applyPromotions).toHaveBeenCalledTimes(1)
  })
})

/**
 * A "KODOT MEGJEGYEZTUK" MONDAT (6eae0893, az eles penztarban latva 2027-01-01): a szallitasi mod elott beirt szallitasi
 * kuponnal helyes, de a pontvalasztas utan a kod a kosaron all, es a mondat mellette maradt. PIROSIT: ha a mondat a kosaron
 * allo kod mellett latszik; ha a kod ujbol leesik es nem jon vissza; ha ujratoltes utan elvesz.
 */
describe("a megjegyzett, de most nem érvényesíthető kód mondata", () => {
  const MONDAT = /^PROBAKOD: a kódot megjegyeztük/
  const rajta = [{ id: "promo_1", code: "PROBAKOD" }]
  const mondat = () => screen.queryByTestId("discount-pending-message")

  const bekuld = async (view: ReturnType<typeof render>) => {
    applyPromotions.mockResolvedValue({ ok: true, elfogadva: [] })
    screen.getByTestId("add-discount-button").click()
    const mezo = await screen.findByTestId("discount-input")
    ;(mezo as HTMLInputElement).value = "PROBAKOD"
    ;(mezo.closest("form") as HTMLFormElement).requestSubmit()
    await waitFor(() => expect(mondat()?.textContent).toMatch(MONDAT))
    return view
  }

  it("eltűnik, amint a kód a kosáron van, és visszajön, ha a kosárról újra lekerül", async () => {
    const view = await bekuld(render(<DiscountCode cart={kosar()} />))

    view.rerender(<DiscountCode cart={kosar(rajta)} />)
    expect(mondat()).toBeNull()

    view.rerender(<DiscountCode cart={kosar()} />)
    await waitFor(() => expect(mondat()?.textContent).toMatch(MONDAT))
  })

  it("újratöltés után is áll, csukott mező mellett is", async () => {
    const view = await bekuld(render(<DiscountCode cart={kosar()} />))
    view.unmount()

    render(<DiscountCode cart={kosar()} />)
    await waitFor(() => expect(mondat()?.textContent).toMatch(MONDAT))
    expect(screen.queryByTestId("discount-input")).toBeNull()
  })

  it("egy rossz második kódnál is az elsőt nevezi meg; az „Elvetem” után nincs mondat, és nem is jön vissza", async () => {
    const view = await bekuld(render(<DiscountCode cart={kosar()} />))

    applyPromotions.mockResolvedValue({
      ok: false,
      kod: "cartPage.discountInvalid",
    })
    const mezo = screen.getByTestId("discount-input") as HTMLInputElement
    mezo.value = "ROSSZKOD"
    ;(mezo.closest("form") as HTMLFormElement).requestSubmit()
    await screen.findByText(/nem érvényes/)
    expect(mondat()?.textContent).toMatch(MONDAT)
    expect(mondat()?.textContent).not.toMatch(/ROSSZKOD/)

    fireEvent.click(screen.getByTestId("discount-pending-drop"))
    expect(mondat()).toBeNull()
    view.unmount()
    render(<DiscountCode cart={kosar()} />)
    await act(async () => undefined)
    expect(mondat()).toBeNull()
  })

  it("megjegyzett kód nélkül nincs mondat", async () => {
    render(<DiscountCode cart={kosar()} />)
    await act(async () => undefined)
    expect(mondat()).toBeNull()
  })
})
