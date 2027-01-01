import { HttpTypes } from "@medusajs/types"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

const oldal = vi.hoisted(() => ({ szegmens: "hu" }))

const sorrend = vi.hoisted(() => ({ log: [] as string[] }))
const stripe = vi.hoisted(() => ({ confirmPayment: vi.fn() }))
const mezo = vi.hoisted(() => ({ update: vi.fn() }))
const elements = vi.hoisted(() => ({
  submit: vi.fn(),
  getElement: vi.fn(() => mezo),
}))

vi.mock("@stripe/react-stripe-js", () => ({
  useStripe: () => stripe,
  useElements: () => elements,
}))
const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useParams: () => ({ countryCode: oldal.szegmens }),
  unstable_rethrow: () => {},
}))
vi.mock("@lib/data/cart", () => ({
  tovabbHaMarLeadva: vi.fn(async () => ({ leadva: false })),
  placeOrder: vi.fn(async () => {
    sorrend.log.push("placeOrder")
    return { ok: true }
  }),
}))
vi.mock("@lib/data/stripe", () => ({
  inditsStripeKozosFizetest: vi.fn(async () => {
    sorrend.log.push("stripe-start")
    return { ok: true, titok: "pi_joint_secret" }
  }),
  stripeVisszarendezes: vi.fn(async () => {
    sorrend.log.push("stripe-rejoin")
  }),
  jelentKartyaElutasitast: vi.fn(async () => {
    sorrend.log.push("elutasitas-jelzes")
  }),
}))

import {
  inditsStripeKozosFizetest,
  jelentKartyaElutasitast,
  stripeVisszarendezes,
} from "@lib/data/stripe"
import { placeOrder, tovabbHaMarLeadva } from "@lib/data/cart"
import PaymentButton from "./index"
import PenztarUzenet from "../penztar-uzenet"
import { MEGRENDEL_GOMB_FELIRAT } from "@lib/util/megrendeles"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  sorrend.log.length = 0
  oldal.szegmens = "hu"
})

const kosar = {
  id: "cart-1",
  total: 59980,
  email: "vevo@example.test",
  shipping_address: { id: "a1", country_code: "hu" },
  billing_address: {
    id: "a2",
    country_code: "hu",
    first_name: "Teszt",
    last_name: "Elek",
  },
  shipping_methods: [{ id: "sm-1" }],
  payment_collection: { payment_sessions: [] },
} as unknown as HttpTypes.StoreCart

const lead = () => {
  render(<PaymentButton cart={kosar} stripeKozos data-testid="submit" />)
  fireEvent.click(screen.getByTestId("submit"))
}

/**
 * A VEGYES KOSÁR STRIPE-FIZETÉSE A LEADÁSKOR (Balázs 2026-10-01, 1-es út).
 * MI PIROSÍT: a háttér bontása a kártyamező ellenőrzése ELŐTT; a megerősítés
 * nem a közös intent titkával; a leadás a zárolás nélkül; egy elutasított
 * kártya után a kosár bontva és a zárolás rajta marad.
 */
describe("StripeKozosGomb", () => {
  // A NYELV A LEADASSAL UTAZIK (angol nezet, 2026-11-19): az angol oldal szegmense eljut a szerver-muveletig, kulonben a visszaigazolas magyarul nyilna
  it("a leadás megkapja az oldal szegmensét (angol oldalon `en-hu`)", async () => {
    oldal.szegmens = "en-hu"
    elements.submit.mockImplementation(async () => ({}))
    stripe.confirmPayment.mockResolvedValue({
      paymentIntent: { status: "requires_capture" },
    })
    lead()
    await waitFor(() => expect(placeOrder).toHaveBeenCalled())
    expect(inditsStripeKozosFizetest).toHaveBeenCalledWith("cart-1", 59980)
    expect(placeOrder).toHaveBeenCalledWith(undefined, "en-hu", {
      megerositettKartya: true,
      latottOsszeg: 59980,
    })
  })

  it("ellenőriz, bont és közös intentet kér, a titkával erősít meg, aztán lead", async () => {
    elements.submit.mockImplementation(async () => {
      sorrend.log.push("submit")
      return {}
    })
    stripe.confirmPayment.mockImplementation(async () => {
      sorrend.log.push("confirm")
      return { paymentIntent: { status: "requires_capture" } }
    })
    lead()
    await waitFor(() => expect(placeOrder).toHaveBeenCalled())
    expect(sorrend.log).toEqual([
      "submit",
      "stripe-start",
      "confirm",
      "placeOrder",
    ])
    expect(stripe.confirmPayment.mock.calls[0][0]).toMatchObject({
      elements,
      clientSecret: "pi_joint_secret",
      redirect: "if_required",
    })
  })

  // 6f5b8911: a `stripe-start` a zárolás előtt jelzi az elkelt egyedi darabot; a vevő a kosárra kerül a darabbal
  it.each([
    ["hu", "/hu/cart?elkelt=egyedi-korall"],
    ["en-hu", "/en-hu/cart?elkelt=egyedi-korall"],
  ])(
    "elkelt egyedi darabnál a kosárra visz a darabbal, megerősítés nincs (%s oldal)",
    async (szegmens, ut) => {
      oldal.szegmens = szegmens
      elements.submit.mockImplementation(async () => ({}))
      vi.mocked(inditsStripeKozosFizetest).mockResolvedValueOnce({
        ok: false,
        uzenet: "x",
        elkelt: [{ title: "Egyedi korall", handle: "egyedi-korall" }],
      })
      lead()
      await waitFor(() => expect(router.push).toHaveBeenCalledWith(ut))
      expect(stripe.confirmPayment).not.toHaveBeenCalled()
      expect(screen.queryByTestId("stripe-payment-error-message")).toBeNull()
    },
  )

  it("elutasított kártya: a kosár visszarendeződik, a hiba látszik, leadás nincs", async () => {
    elements.submit.mockResolvedValue({})
    stripe.confirmPayment.mockResolvedValue({
      error: {
        message: "A kártyát elutasították.",
        payment_intent: { status: "requires_payment_method" },
      },
    })
    lead()
    expect(
      await screen.findByText("A kártyát elutasították."),
    ).toBeInTheDocument()
    expect(stripeVisszarendezes).toHaveBeenCalledWith("cart-1")
    expect(placeOrder).not.toHaveBeenCalled()
  })

  it("a kártyamező hibájánál a háttérhez sem nyúl", async () => {
    elements.submit.mockResolvedValue({
      error: { message: "Hiányzó kártyaszám." },
    })
    lead()
    expect(await screen.findByText("Hiányzó kártyaszám.")).toBeInTheDocument()
    expect(inditsStripeKozosFizetest).not.toHaveBeenCalled()
    expect(stripe.confirmPayment).not.toHaveBeenCalled()
  })

  // egy régi kiadás nyitva maradt lapja: a szerver-művelet hívása maga dob
  it("ha az indítás el sem ér a boltig, mondat jön, és a gomb újra nyomható", async () => {
    elements.submit.mockResolvedValue({})
    vi.mocked(inditsStripeKozosFizetest).mockRejectedValueOnce(new Error("x"))
    lead()
    expect(await screen.findByText(/Frissítsd az oldalt/)).toBeInTheDocument()
    expect(screen.getByTestId("submit")).toBeEnabled()
    expect(stripe.confirmPayment).not.toHaveBeenCalled()
  })

  it("ha a hiba a kártya megerősítése után jön, nem mondja, hogy a kártyát nem terheltük", async () => {
    elements.submit.mockResolvedValue({})
    stripe.confirmPayment.mockRejectedValueOnce(new Error("x"))
    lead()
    await screen.findByTestId("stripe-payment-error-message")
    expect(screen.queryByText(/nem terheltük/)).toBeNull()
  })

  it("ha az indítás nem sikerül, kártyát sem erősít meg", async () => {
    elements.submit.mockResolvedValue({})
    vi.mocked(inditsStripeKozosFizetest).mockResolvedValueOnce({
      ok: false,
      uzenet: "Most nem sikerült.",
    })
    lead()
    expect(await screen.findByText("Most nem sikerült.")).toBeInTheDocument()
    expect(stripe.confirmPayment).not.toHaveBeenCalled()
  })

  /*
    A REDESIGN ALLAPOTAI (a keretek 477:*). MI PIROSIT: a bank elutasitasa nem
    a rogzitett mondattal es nem "Próbáld újra" gombbal jelenik meg; a Stripe
    sajat validacios hibaja meg egyszer kiirodik; a mezo nem zarolodik a
    fizetes alatt; egy dupla kattintas masodik fizetest indit.
  */
  it("a bank elutasítása: a rögzített mondat, a gomb „Próbáld újra”, a kosár visszarendeződik", async () => {
    elements.submit.mockResolvedValue({})
    stripe.confirmPayment.mockResolvedValue({
      error: {
        type: "card_error",
        message: "Your card was declined.",
        payment_intent: { status: "requires_payment_method" },
      },
    })
    lead()
    expect(
      await screen.findByText(
        "A kártyás fizetés nem sikerült. Próbáld újra, vagy válassz másik fizetési módot.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByTestId("submit")).toHaveTextContent("Próbáld újra")
    expect(screen.queryByText("Your card was declined.")).toBeNull()
    expect(stripeVisszarendezes).toHaveBeenCalledWith("cart-1")
    // az elutasítást a visszarendezés ELŐTT jelezzük: az eldobja a munkameneteket, amiből a háttér a Stripe-ot olvassa (card cdb171a9)
    expect(jelentKartyaElutasitast).toHaveBeenCalledWith("cart-1")
    expect(sorrend.log.indexOf("elutasitas-jelzes")).toBeGreaterThanOrEqual(0)
    expect(sorrend.log.indexOf("elutasitas-jelzes")).toBeLessThan(
      sorrend.log.indexOf("stripe-rejoin"),
    )
  })

  it("a nem elutasítás jellegű hiba (a bank nem válaszol) visszarendez, de elutasítást nem jelez", async () => {
    elements.submit.mockResolvedValue({})
    stripe.confirmPayment.mockResolvedValue({
      error: {
        type: "api_connection_error",
        message: "network",
        payment_intent: { status: "requires_payment_method" },
      },
    })
    lead()
    await waitFor(() =>
      expect(stripeVisszarendezes).toHaveBeenCalledWith("cart-1"),
    )
    expect(jelentKartyaElutasitast).not.toHaveBeenCalled()
  })

  it("a Stripe validációs hibáját nem írja ki még egyszer, és a háttérhez sem nyúl", async () => {
    elements.submit.mockResolvedValue({
      error: { type: "validation_error", message: "Hibás kártyaszám." },
    })
    lead()
    await waitFor(() =>
      expect(screen.getByTestId("submit")).toHaveTextContent(
        MEGRENDEL_GOMB_FELIRAT,
      ),
    )
    expect(screen.queryByText("Hibás kártyaszám.")).toBeNull()
    expect(inditsStripeKozosFizetest).not.toHaveBeenCalled()
    expect(jelentKartyaElutasitast).not.toHaveBeenCalled()
  })

  it("fizetés közben a mező zárolva, a gomb „Feldolgozás…”, és egy dupla kattintás egy fizetés", async () => {
    let enged: (v: unknown) => void = () => {}
    elements.submit.mockResolvedValue({})
    stripe.confirmPayment.mockImplementation(
      () => new Promise((r) => (enged = r)),
    )
    render(<PaymentButton cart={kosar} stripeKozos data-testid="submit" />)
    const gomb = screen.getByTestId("submit")
    fireEvent.click(gomb)
    fireEvent.click(gomb)
    await waitFor(() => expect(stripe.confirmPayment).toHaveBeenCalled())
    expect(gomb).toHaveTextContent("Feldolgozás…")
    expect(mezo.update).toHaveBeenCalledWith({ readOnly: true })
    enged({ paymentIntent: { status: "requires_capture" } })
    await waitFor(() => expect(placeOrder).toHaveBeenCalled())
    expect(inditsStripeKozosFizetest).toHaveBeenCalledTimes(1)
    expect(stripe.confirmPayment).toHaveBeenCalledTimes(1)
    expect(mezo.update).toHaveBeenLastCalledWith({ readOnly: false })
  })
})

/**
 * A LEADÁS VÁLASZA ELVESZETT (2dbd6e5f, mérve a teszt kirakaton 2026-12-26). MI PIROSIT: ha a vevő hibát lát egy leadott
 * rendelésre; ha a következő nyomás új fizetést indít egy már leadott kosárra.
 */
describe("a már leadott kosár", () => {
  it("elveszett válasz után a kosár állapotát kérdezi, és nem ír ki hibát", async () => {
    elements.submit.mockImplementation(async () => ({}))
    stripe.confirmPayment.mockResolvedValue({
      paymentIntent: { status: "requires_capture" },
    })
    vi.mocked(placeOrder).mockRejectedValueOnce(new Error("network"))
    vi.mocked(tovabbHaMarLeadva)
      .mockResolvedValueOnce({ leadva: false })
      .mockResolvedValueOnce({ leadva: true })
    lead()
    await waitFor(() => expect(tovabbHaMarLeadva).toHaveBeenCalledTimes(2))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByTestId("stripe-payment-error-message")).toBeNull()
  })

  it("újabb nyomás egy leadott kosáron nem indít fizetést", async () => {
    vi.mocked(tovabbHaMarLeadva).mockResolvedValueOnce({ leadva: true })
    lead()
    await waitFor(() => expect(tovabbHaMarLeadva).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(inditsStripeKozosFizetest).not.toHaveBeenCalled()
    expect(stripe.confirmPayment).not.toHaveBeenCalled()
    expect(placeOrder).not.toHaveBeenCalled()
  })
})

// the box above the step says why; the line under the button does not say it a second time
describe("the refusal sentence is said once", () => {
  const MONDAT =
    "A rendelés nem jött létre, a kártyás zárolást visszavontuk. A kosarad megmaradt, próbáld újra."
  const elbukik = () => {
    elements.submit.mockImplementation(async () => ({}))
    stripe.confirmPayment.mockResolvedValue({
      paymentIntent: { status: "requires_capture" },
    })
    vi.mocked(placeOrder).mockResolvedValue({
      ok: false,
      uzenet: MONDAT,
      kod: "checkoutPayment.errNotPlacedReleased",
    })
  }

  it("with the box on the page: one copy, and every refusal brings the box into view with the focus", async () => {
    const gorget = vi.fn()
    Element.prototype.scrollIntoView = gorget
    elbukik()
    render(
      <>
        <PenztarUzenet fajta="elengedve" />
        <PaymentButton cart={kosar} stripeKozos data-testid="submit" />
      </>,
    )
    expect(gorget).toHaveBeenCalledTimes(1)
    const doboz = screen.getByTestId("penztar-uzenet")

    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.click(screen.getByTestId("submit"))
    await waitFor(() => expect(gorget).toHaveBeenCalledTimes(2))
    expect(screen.getAllByText(MONDAT)).toHaveLength(1)
    expect(document.activeElement).toBe(doboz)

    // the second refusal changes nothing in the box, the button still takes the buyer there
    doboz.blur()
    expect(document.activeElement).not.toBe(doboz)
    fireEvent.click(screen.getByTestId("submit"))
    await waitFor(() => expect(gorget).toHaveBeenCalledTimes(3))
    expect(screen.getAllByText(MONDAT)).toHaveLength(1)
    expect(document.activeElement).toBe(doboz)
  })

  it("without the box the line under the button says it", async () => {
    elbukik()
    lead()
    await waitFor(() => expect(screen.getByText(MONDAT)).toBeInTheDocument())
  })
})
