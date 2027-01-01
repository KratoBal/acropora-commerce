import { HttpTypes } from "@medusajs/types"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { fireEvent } from "@testing-library/dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// A Stripe szerver-muveletei: a teszt-kornyezetben a `server-only` orzo miatt
// nem toltodhetnek be, ezert mock.
vi.mock("@lib/data/stripe", () => ({
  valasszKartyatVegyesKosarra: vi.fn().mockResolvedValue({ ok: true }),
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))

const initiatePaymentSession = vi.fn()
const egyeztesdAzUtanvetDijat = vi.fn()
const refresh = vi.fn()

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn(), refresh }),
  useSearchParams: () => new URLSearchParams("step=payment"),
}))

vi.mock("@lib/data/cart", () => ({
  initiatePaymentSession: (...args: unknown[]) =>
    initiatePaymentSession(...args),
}))

vi.mock("@lib/data/payment", () => ({
  egyeztesdAzUtanvetDijat: (...args: unknown[]) =>
    egyeztesdAzUtanvetDijat(...args),
}))

import Payment from "./index"

afterEach(cleanup)
beforeEach(() => {
  initiatePaymentSession.mockReset()
  initiatePaymentSession.mockResolvedValue({ ok: true })
  egyeztesdAzUtanvetDijat.mockReset()
  refresh.mockReset()
})

function kosar() {
  return {
    id: "cart-1",
    currency_code: "huf",
    email: "vevo@example.test",
    shipping_address: { id: "addr-1", country_code: "hu" },
    billing_address: { id: "addr-2", country_code: "hu" },
    shipping_methods: [{ id: "sm-1" }],
    payment_collection: { payment_sessions: [] },
  } as unknown as HttpTypes.StoreCart
}

function utanvetetValaszt() {
  render(
    <Payment
      cart={kosar()}
      availablePaymentMethods={[{ id: "pp_acropora_cod" }]}
      engedelyezettModok={[{ id: "pp_acropora_cod", role: "COD" }]}
    />,
  )
  fireEvent.click(screen.getByText("Utánvét"))
}

describe("az utánvét választása", () => {
  /**
   * A HÁROM LÉPÉS SORRENDJE, ÉS EZ A SPEC LÉNYEGE.
   *
   * A díj felvitele mozdítja a végösszeget, a Medusa pedig eldobja azt a
   * fizetési munkamenetet, ami már nem illik a végösszeghez. A válasz ezt a
   * `valasztottSzerep: null` értékkel mondja meg. Újraindítás nélkül a lánc
   * NEM hibázik, csak elromlik: a vevő látná a díjat, és fizetés közben tűnne
   * el alóla a munkamenet.
   */
  it("a díj felvitele után ÚJRA elindítja a fizetési munkamenetet", async () => {
    egyeztesdAzUtanvetDijat.mockResolvedValue({
      ok: true,
      dij: 450,
      valasztottSzerep: null,
    })

    utanvetetValaszt()

    await waitFor(() => expect(initiatePaymentSession).toHaveBeenCalledTimes(2))
    expect(egyeztesdAzUtanvetDijat).toHaveBeenCalledWith("cart-1")
    expect(refresh).toHaveBeenCalled()
  })

  /**
   * A MÁSIK IRÁNY, ENÉLKÜL AZ ELŐZŐ ÁLLÍTÁS NEM BIZONYÍT SEMMIT: egy olyan
   * változat, ami MINDIG kétszer indít munkamenetet, az előző teszten is
   * átmenne.
   */
  it("ha a munkamenet túlélte, NEM indítja el másodszor", async () => {
    egyeztesdAzUtanvetDijat.mockResolvedValue({
      ok: true,
      dij: 0,
      valasztottSzerep: "PAY_AT_STORE",
    })

    utanvetetValaszt()

    await waitFor(() => expect(egyeztesdAzUtanvetDijat).toHaveBeenCalled())
    expect(initiatePaymentSession).toHaveBeenCalledTimes(1)
  })

  it("a díjat a háttér válaszából írja ki, forintban", async () => {
    egyeztesdAzUtanvetDijat.mockResolvedValue({
      ok: true,
      dij: 450,
      valasztottSzerep: null,
    })

    utanvetetValaszt()

    await waitFor(() =>
      expect(screen.getByTestId("utanvet-dij").textContent).toContain("450"),
    )
  })

  /**
   * A KIRAKAT NEM TALÁL KI ÖSSZEGET. Nulla díjnál nincs mit kiírni, és
   * különösen nem a kódban álló 450-es tartalék: az a HÁTTERÉ, és a háttér
   * küldi a válaszában, ha érvényes.
   */
  it("nulla díjnál semmilyen összeg nem jelenik meg", async () => {
    egyeztesdAzUtanvetDijat.mockResolvedValue({
      ok: true,
      dij: 0,
      valasztottSzerep: "COD",
    })

    utanvetetValaszt()

    await waitFor(() => expect(egyeztesdAzUtanvetDijat).toHaveBeenCalled())
    expect(screen.queryByTestId("utanvet-dij")).toBeNull()
  })

  it("az egyeztetés hibáját kiírja, és nem indít újabb munkamenetet", async () => {
    egyeztesdAzUtanvetDijat.mockResolvedValue({
      ok: false,
      uzenet: "A fizetés most nem sikerült.",
    })

    utanvetetValaszt()

    await waitFor(() =>
      expect(
        screen.getByTestId("payment-method-error-message").textContent,
      ).toContain("nem sikerült"),
    )
    expect(initiatePaymentSession).toHaveBeenCalledTimes(1)
  })

  /**
   * AZ EGYEZTETÉS MINDEN MÓDNÁL LEFUT, nem csak az utánvétnél: a végpont
   * összevezet, nem hozzáad. Ha csak utánvétnél hívnánk, az utánvétről
   * kártyára váltó vevőnél a díj ottmaradna -- a munkamenet létrehozása nem
   * frissíti a kosarat, tehát semmi más nem venné le.
   */
  it("bolti fizetés választásakor IS lefut az egyeztetés", async () => {
    egyeztesdAzUtanvetDijat.mockResolvedValue({
      ok: true,
      dij: 0,
      valasztottSzerep: "PAY_AT_STORE",
    })

    render(
      <Payment
        cart={kosar()}
        availablePaymentMethods={[{ id: "pp_system_default" }]}
        engedelyezettModok={[{ id: "pp_system_default", role: "PAY_AT_STORE" }]}
      />,
    )
    fireEvent.click(
      screen.getByText(
        "Fizetés készpénzzel vagy bankkártyával átvételkor az üzletben",
      ),
    )

    await waitFor(() =>
      expect(egyeztesdAzUtanvetDijat).toHaveBeenCalledWith("cart-1"),
    )
  })

  /**
   * AZ UTANVET ALCIME A KIVALASZTOTT SZALLITASI MODHOZ IGAZODIK (Balazs 2026-12-14, cd3f0912; a szovegek es a szabaly: `utanvet-alcim.spec.ts`). MI PIROSIT: ha a kartya alatt nem a valasztott mod szovege allna
   * (a GLS automata keszpenzt igerne); ha mod nelkul konkret szoveg jelenne meg; ha a masik fizetesi mod (bolti fizetes) is utanvet-alcimet kapna.
   */
  it("a COD kartya alatt a valasztott mod szovege all: GLS automata, GLS pont, futar, es mod nelkul a semleges", () => {
    const modok = [
      {
        nev: "GLS automata",
        mod: {
          id: "sm-1",
          name: "GLS csomagpont",
          data: { gls_pickup_point: { id: "x", type: "parcel-locker" } },
        },
        szoveg: "Fizetés bankkártyával átvételkor a GLS automatánál.",
      },
      {
        nev: "GLS pont",
        mod: {
          id: "sm-1",
          name: "GLS csomagpont",
          data: {
            gls_pickup_point: {
              id: "x",
              type: "parcel-shop",
              features: ["acceptsCard", "acceptsCash"],
            },
          },
        },
        szoveg:
          "Fizetés készpénzzel vagy bankkártyával átvételkor a GLS csomagpontban.",
      },
      {
        nev: "futár",
        mod: { id: "sm-1", name: "GLS házhozszállítás", data: {} },
        szoveg: "Fizetés készpénzzel vagy bankkártyával átvételkor a futárnál.",
      },
      { nev: "nincs mód", mod: null, szoveg: "Fizetés átvételkor." },
    ]
    for (const { nev, mod, szoveg } of modok) {
      const c = kosar() as unknown as { shipping_methods: unknown[] }
      c.shipping_methods = mod ? [mod] : []
      const { unmount } = render(
        <Payment
          cart={c as never}
          availablePaymentMethods={[{ id: "pp_acropora_cod" }]}
          engedelyezettModok={[{ id: "pp_acropora_cod", role: "COD" }]}
        />,
      )
      expect(screen.getByText(szoveg), nev).toBeTruthy()
      unmount()
    }
  })

  it("a bolti fizetés kártyáján nincs utánvét-alcím", () => {
    render(
      <Payment
        cart={kosar()}
        availablePaymentMethods={[{ id: "pp_system_default" }]}
        engedelyezettModok={[{ id: "pp_system_default", role: "PAY_AT_STORE" }]}
      />,
    )
    expect(screen.queryByText("Fizetés átvételkor.")).toBeNull()
    expect(screen.queryByText(/futárnál|GLS|Foxpost/)).toBeNull()
  })
})

/*
  A DÍJ A FIZETÉSI MÓD VÁLASZTÁSÁNÁL LÁTSZIK, NEM A KOSÁRBAN (Balázs, 2026-12-14, 0a1b0ee6): „Utánvét +450 Ft”, még a választás előtt.
  MI PIROSIT: a felirat hiányzik; másik mód is megkapja; 0-s vagy hiányzó ajánlatnál (null: a beállítás nem olvasható) mégis kiírja.
*/
describe("az utánvét díja a fizetési mód mellett", () => {
  const megjelenik = (utanvetDijAjanlat: number | null | undefined) =>
    render(
      <Payment
        cart={kosar()}
        availablePaymentMethods={[
          { id: "pp_acropora_cod" },
          { id: "pp_system_default" },
        ]}
        engedelyezettModok={[
          { id: "pp_acropora_cod", role: "COD" },
          { id: "pp_system_default", role: "PAY_AT_STORE" },
        ]}
        utanvetDijAjanlat={utanvetDijAjanlat}
      />,
    )

  it("az utánvét mellett a választás előtt is ott áll: +450 Ft, a másik mód mellett nem", () => {
    megjelenik(450)
    const felarak = screen.getAllByTestId("fizetesi-mod-felar")
    expect(felarak).toHaveLength(1)
    expect(felarak[0]!.textContent?.replace(/\s/g, "")).toBe("+450Ft")
    expect(screen.getByTestId("fizetesi-mod-pp_acropora_cod")).toContainElement(
      felarak[0]!,
    )
  })

  it("0, null vagy hiányzó ajánlatnál nincs felirat", () => {
    for (const ajanlat of [0, null, undefined]) {
      const { unmount } = megjelenik(ajanlat)
      expect(screen.queryByTestId("fizetesi-mod-felar")).toBeNull()
      unmount()
    }
  })
})

/*
  KORALL SZÖVEGEI AZ AJÁNDÉKKÁRTYÁRA (0a1b0ee6, 72492): részleges fedezetnél az utánvét mellett, hogy a kártya a díjat is fedezi; teljes
  fedezetnél a „Fizetési mód: Ajándékkártya” alatt, hogy átvételkor nincs mit fizetni. MI PIROSIT: kártya nélkül is megjelenik; a teljes
  fedezet mondata hiányzik.
*/
describe("az ajándékkártya és az utánvét szövegei", () => {
  const kartyaval = (total: number) =>
    ({
      ...(kosar() as object),
      total,
      credit_lines: [
        {
          reference: "gift_card",
          amount: 500,
          metadata: { code_last4: "4VJC" },
        },
      ],
    }) as unknown as HttpTypes.StoreCart
  const fizetes = (cart: HttpTypes.StoreCart) =>
    render(
      <Payment
        cart={cart}
        availablePaymentMethods={[{ id: "pp_acropora_cod" }]}
        engedelyezettModok={[{ id: "pp_acropora_cod", role: "COD" }]}
        utanvetDijAjanlat={450}
      />,
    )

  it("részleges fedezetnél az utánvét mellett áll, hogy a kártya a díjat is fedezi; kártya nélkül nem", () => {
    const { unmount } = fizetes(kartyaval(1600))
    expect(screen.getByTestId("utanvet-ajandekkartya").textContent).toContain(
      "a díjat is fedezi",
    )
    unmount()
    fizetes(kosar())
    expect(screen.queryByTestId("utanvet-ajandekkartya")).toBeNull()
  })

  it("teljes fedezetnél a fizetési mód alatt: átvételkor nincs mit fizetni", () => {
    fizetes(kartyaval(0))
    expect(
      screen.getAllByTestId("ajandekkartya-teljes-fedezet")[0]!.textContent,
    ).toContain("átvételkor nincs mit fizetned")
    // the card's own title says it; a second small one under it was a repetition
    expect(screen.queryByText("Fizetési mód")).toBeNull()
  })
})
