import { HttpTypes } from "@medusajs/types"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const kereso = vi.hoisted(() => ({
  ertek: "step=payment&ellenorzes=1&payment_intent=pi_1",
}))
const oldal = vi.hoisted(() => ({ szegmens: "hu" }))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: oldal.szegmens }),
  usePathname: () => "/hu/checkout",
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(kereso.ertek),
  unstable_rethrow: () => {},
}))
vi.mock("@lib/data/stripe", () => ({
  valasszKartyatVegyesKosarra: vi.fn(),
  inditsStripeKozosFizetest: vi.fn(),
  stripeVisszarendezes: vi.fn(),
}))
vi.mock("@lib/data/cart", () => ({
  initiatePaymentSession: vi.fn().mockResolvedValue({ ok: true }),
  placeOrder: vi.fn(),
}))
vi.mock("@modules/checkout/components/payment-button/kosar-mar-leadva", () => ({
  kosarMarLeadva: vi.fn(async () => ({ leadva: false })),
}))
vi.mock("@lib/data/payment", () => ({
  egyeztesdAzUtanvetDijat: vi.fn(),
}))
vi.mock("@lib/util/stripe-kulcs", () => ({
  STRIPE_PUBLIKUS_KULCS: "pk_test_helyi_proba",
}))
vi.mock("@stripe/react-stripe-js", () => ({
  PaymentElement: () => <div data-testid="kartyamezo" />,
  useStripe: () => ({}),
  useElements: () => ({
    getElement: () => null,
    submit: async () => ({ error: { message: "Hiányos kártyaadat." } }),
  }),
}))

import { placeOrder } from "@lib/data/cart"
import { kosarMarLeadva } from "@modules/checkout/components/payment-button/kosar-mar-leadva"
import { StripeContext } from "../payment-wrapper/stripe-wrapper"
import Payment from "./index"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  oldal.szegmens = "hu"
})

const STRIPE = "pp_stripe_stripe"
const kosar = (munkamenetek: unknown[]) =>
  ({
    id: "cart-1",
    email: "vevo@example.test",
    total: 14000,
    currency_code: "huf",
    shipping_address: { id: "a1", country_code: "hu" },
    billing_address: { id: "a2", country_code: "hu" },
    shipping_methods: [{ id: "sm-1" }],
    payment_collection: { payment_sessions: munkamenetek },
  }) as unknown as HttpTypes.StoreCart

const KARTYA = {
  id: "ps-1",
  provider_id: STRIPE,
  status: "pending",
  data: { id: "pi_1" },
}

// `megerositve` is the page's answer from its uncached read; `munkamenetek` is what the cached cart shows
const rajzol = (
  munkamenetek: unknown[] = [KARTYA],
  vegyes = false,
  megerositve = true,
) =>
  render(
    <StripeContext.Provider value={true}>
      <Payment
        vegyes={vegyes}
        visszateresMegerositve={megerositve}
        cart={kosar(munkamenetek)}
        availablePaymentMethods={[{ id: STRIPE }]}
        engedelyezettModok={[{ id: STRIPE, role: "ONLINE_CARD" }]}
      />
    </StripeContext.Provider>,
  )

/**
 * A 3DS UTANI VISSZATERES A FIZETESI LEPESBEN (477:619 / 477:1217, 477:315).
 * MI PIROSIT: a visszatero vevo a sima penztarat latja az ellenorzes helyett;
 * a leadas nem indul el; egy sikertelen leadas utan az ellenorzes allapot
 * beragad; a bank elutasitasa utan nem a rogzitett mondat es "Próbáld újra"
 * all.
 */
describe("a fizetési lépés a 3DS után", () => {
  it("ellenorzes=1: „Fizetés ellenőrzése…”, a gomb „Ellenőrzés…”, és a leadás indul", async () => {
    kereso.ertek = "step=payment&ellenorzes=1&payment_intent=pi_1"
    vi.mocked(placeOrder).mockReturnValue(new Promise(() => {}))
    rajzol()
    expect(screen.getByText("Fizetés ellenőrzése…")).toBeInTheDocument()
    expect(
      screen.getByText("A banki hitelesítés eredményét ellenőrizzük."),
    ).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ellenőrzés…" })).toBeDisabled()
    await waitFor(() => expect(placeOrder).toHaveBeenCalledTimes(1))
    expect(screen.queryByTestId("submit-payment-button")).toBeNull()
  })

  // A NYELV A LEADASSAL UTAZIK (angol nezet, 2026-11-19): az angol oldal szegmense eljut a szerver-muveletig, kulonben a visszaigazolas magyarul nyilna
  it("a leadás megkapja az oldal szegmensét (angol oldalon `en-hu`)", async () => {
    kereso.ertek = "step=payment&ellenorzes=1&payment_intent=pi_1"
    oldal.szegmens = "en-hu"
    vi.mocked(placeOrder).mockReturnValue(new Promise(() => {}))
    rajzol()
    await waitFor(() => expect(placeOrder).toHaveBeenCalledTimes(1))
    expect(placeOrder).toHaveBeenCalledWith("cart-1", "en-hu", {
      megerositettKartya: true,
      gombNelkul: { paymentIntent: "pi_1" },
    })
  })

  // a 3DS utani leadas megerositett kartyas: elbukva a zarolas nem maradhat (2dbd6e5f, nem vegyesnel is: 9162016f)
  it("vegyes kosárnál is megerősített kártyásként indul a leadás", async () => {
    kereso.ertek = "step=payment&ellenorzes=1&payment_intent=pi_1"
    vi.mocked(placeOrder).mockReturnValue(new Promise(() => {}))
    rajzol([KARTYA], true)
    await waitFor(() => expect(placeOrder).toHaveBeenCalledTimes(1))
    expect(placeOrder).toHaveBeenCalledWith("cart-1", "hu", {
      megerositettKartya: true,
      gombNelkul: { paymentIntent: "pi_1" },
    })
  })

  it("ha a leadás nem sikerül, az ellenőrzés nem ragad be, és a hiba látszik", async () => {
    kereso.ertek = "step=payment&ellenorzes=1&payment_intent=pi_1"
    vi.mocked(placeOrder).mockResolvedValue({
      ok: false,
      uzenet: "A rendelést most nem sikerült leadni.",
    } as never)
    rajzol()
    expect(
      await screen.findByText("A rendelést most nem sikerült leadni."),
    ).toBeInTheDocument()
    expect(screen.queryByText("Fizetés ellenőrzése…")).toBeNull()
  })

  it("elveszett válasznál előbb a kosárra kérdez rá, és leadottnál nem ír hibát", async () => {
    kereso.ertek = "step=payment&ellenorzes=1&payment_intent=pi_1"
    vi.mocked(placeOrder).mockRejectedValue(new Error("fetch failed"))
    vi.mocked(kosarMarLeadva).mockResolvedValue({ leadva: true })
    rajzol()
    await waitFor(() => expect(kosarMarLeadva).toHaveBeenCalledWith("hu"))
    expect(
      screen.queryByText(/A rendelés leadása most nem sikerült/),
    ).toBeNull()
  })

  it("redirect_status=failed: a rögzített mondat a mező alatt, a gomb „Próbáld újra”", () => {
    kereso.ertek = "step=payment&redirect_status=failed"
    rajzol([
      {
        id: "ps_1",
        provider_id: STRIPE,
        status: "pending",
        data: { client_secret: "cs_1" },
      },
    ])
    expect(screen.getByTestId("stripe-elutasitva")).toHaveTextContent(
      "A kártyás fizetés nem sikerült. Próbáld újra, vagy válassz másik fizetési módot.",
    )
    expect(screen.getByTestId("submit-order-button")).toHaveTextContent(
      "Próbáld újra",
    )
  })
})

// b3ac8a37: the address alone never places an order, the page's answer on an uncached read does
describe("leadás Megrendel gomb nélkül csak a megerősített 3DS visszatérésre", () => {
  const vissza = "ellenorzes=1&payment_intent=pi_1"

  it("a tárazott kosáron még nincs munkamenet, a lap megerősítette: a leadás elindul", async () => {
    kereso.ertek = `step=payment&${vissza}`
    vi.mocked(placeOrder).mockReturnValue(new Promise(() => {}))
    rajzol([])
    await waitFor(() => expect(placeOrder).toHaveBeenCalledTimes(1))
  })

  it.each([
    ["utánvétet választott, az ellenőrzés lépésén", `step=review&${vissza}`],
    ["újratöltötte a fizetést", "step=payment&ellenorzes=1"],
    ["a lap nem erősítette meg", `step=payment&${vissza}`],
  ])(
    "meg nem erősítve nem ad le, szól, és kitisztítja a címet: %s",
    async (_nev, ertek) => {
      window.history.replaceState(null, "", `/hu/checkout?${ertek}`)
      kereso.ertek = ertek
      rajzol([KARTYA], false, false)
      await waitFor(() =>
        expect(window.location.search).not.toContain("ellenorzes"),
      )
      expect(placeOrder).not.toHaveBeenCalled()
      expect(screen.queryByText("Fizetés ellenőrzése…")).toBeNull()
      expect(screen.getByRole("status").textContent).toContain(
        "A fizetésedet ellenőrizzük.",
      )
    },
  )

  it("leadás közben a cím marad (egy újratöltés ugyanezt ellenőrzi), elbukás után kitisztul", async () => {
    window.history.replaceState(null, "", `/hu/checkout?step=payment&${vissza}`)
    kereso.ertek = `step=payment&${vissza}`
    let felelet: (v: unknown) => void = () => {}
    vi.mocked(placeOrder).mockReturnValue(
      new Promise((resolve) => {
        felelet = resolve as (v: unknown) => void
      }) as ReturnType<typeof placeOrder>,
    )
    rajzol()
    await waitFor(() => expect(placeOrder).toHaveBeenCalledTimes(1))
    expect(window.location.search).toContain("ellenorzes=1")
    felelet({ ok: false, uzenet: "nem" })
    await waitFor(() => expect(window.location.search).toBe("?step=payment"))
  })
})

// "A fizetésedet ellenőrizzük" goes once the buyer does something else (barracuda, #1280)
describe("a meg nem erősített visszatérés mondata", () => {
  const COD = "pp_acropora_cod"
  const meg_nem_erositett = () => {
    kereso.ertek = "step=payment&ellenorzes=1&payment_intent=pi_1"
    render(
      <StripeContext.Provider value={true}>
        <Payment
          visszateresMegerositve={false}
          cart={kosar([KARTYA])}
          availablePaymentMethods={[{ id: STRIPE }, { id: COD }]}
          engedelyezettModok={[
            { id: STRIPE, role: "ONLINE_CARD" },
            { id: COD, role: "COD" },
          ]}
        />
      </StripeContext.Provider>,
    )
    expect(
      screen.getByTestId("fizetes-ellenorzese-folyamatban"),
    ).toBeInTheDocument()
  }

  it("másik fizetési mód választásakor eltűnik", async () => {
    meg_nem_erositett()
    fireEvent.click(screen.getByRole("radio", { name: /Utánvét/ }))
    await waitFor(() =>
      expect(
        screen.queryByTestId("fizetes-ellenorzese-folyamatban"),
      ).toBeNull(),
    )
  })

  it("a kártyás gomb megnyomásakor is eltűnik, a gomb hibája egyedül áll", async () => {
    meg_nem_erositett()
    fireEvent.click(screen.getByTestId("submit-order-button"))
    await waitFor(() =>
      expect(
        screen.queryByTestId("fizetes-ellenorzese-folyamatban"),
      ).toBeNull(),
    )
  })
})
