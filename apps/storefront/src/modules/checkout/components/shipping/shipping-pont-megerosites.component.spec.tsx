import { HttpTypes } from "@medusajs/types"
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const setShippingMethod = vi.fn()

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("step=delivery"),
}))
vi.mock("@lib/data/cart", () => ({
  setShippingMethod: (...args: unknown[]) => setShippingMethod(...args),
}))
vi.mock("@lib/data/fulfillment", () => ({
  calculatePriceForShippingOption: vi.fn(async () => null),
}))
vi.mock("@lib/data/csomagpont", () => ({
  searchFoxpostPickupPoints: vi.fn(),
  searchGlsPickupPoints: vi.fn(),
  searchMplPickupPoints: vi.fn(),
}))

import { kosarTetelUjjlenyomat } from "@lib/util/kosar-tetelek"
import {
  megerositettMod,
  mentMegerositest,
  torolMegerositesMemoriat,
} from "@lib/util/szallitas-megerosites"

import Shipping from "./index"

beforeEach(() => {
  setShippingMethod.mockReset().mockResolvedValue({ ok: true })
  window.sessionStorage.clear()
  torolMegerositesMemoriat()
})
afterEach(cleanup)

const mod = (id: string, nev: string) =>
  ({
    id,
    name: nev,
    price_type: "flat",
    amount: 1150,
    insufficient_inventory: false,
    service_zone: { fulfillment_set: { type: "shipping" } },
  }) as unknown as HttpTypes.StoreCartShippingOption

const EGY = [{ id: "li_a", quantity: 1 }]
const KETTO = [{ id: "li_a", quantity: 2 }]

type KosarMod = { opcio: string; adat?: Record<string, unknown> }

const kosar = (modja: KosarMod, tetelek: unknown[]) =>
  ({
    id: "cart_1",
    email: "proba@example.com",
    // a courier method asks for a phone number (shipping-telefon.component.spec.tsx); this file is about the confirmation
    shipping_address: { id: "a1", country_code: "hu", phone: "+36201234567" },
    billing_address: { id: "a2", country_code: "hu" },
    shipping_methods: [
      {
        id: "sm_1",
        shipping_option_id: modja.opcio,
        name: "mod",
        amount: 1150,
        data: modja.adat ?? {},
      },
    ],
    items: tetelek,
    currency_code: "huf",
  }) as unknown as HttpTypes.StoreCart

const PONTOS = [
  {
    nev: "Foxpost",
    opcio: "so-fox",
    adatKulcs: "foxpost_pickup_point",
    props: { foxpostOptionId: "so-fox" },
  },
  {
    nev: "GLS-pont",
    opcio: "so-gls",
    adatKulcs: "gls_pickup_point",
    props: { glsOptions: [{ option_id: "so-gls", heavy: false }] },
  },
  {
    nev: "MPL-pont",
    opcio: "so-mpl",
    adatKulcs: "mpl_pickup_point",
    props: {
      mplOptions: [{ option_id: "so-mpl", kind: "locker" as const }],
    },
  },
]

const elem = (
  pont: (typeof PONTOS)[number],
  modja: KosarMod,
  tetelek: unknown[],
) => (
  <Shipping
    cart={kosar(modja, tetelek)}
    availableShippingMethods={[
      mod(pont.opcio, pont.nev),
      mod("so-haz", "Házhoz"),
    ]}
    {...pont.props}
  />
)

const gomb = () =>
  screen.getByTestId("submit-delivery-option-button") as HTMLButtonElement
const pontRadio = () => screen.getAllByTestId("delivery-option-radio")[0]!
const kijelolt = () =>
  screen
    .getAllByTestId("delivery-option-radio")
    .filter((r) => r.getAttribute("aria-checked") === "true")
/** Amit a fizetesi oldal vedoje kerdez (`szallitas-megerosites-vedo`). */
const vedoAtengedi = (opcio: string, tetelek: unknown[]) =>
  megerositettMod(
    window.sessionStorage,
    "cart_1",
    opcio,
    kosarTetelUjjlenyomat(tetelek as never),
  ) === opcio

/**
 * A CSOMAGPONTOS HUROK (acrobot 84199, murena vegigjarasa): a kosarban mar all a mod a ponttal (uj bongeszo, vagy a kosar tartalma valtozott), a vevo a mod radiojara kattint, a pont "Kivalasztva", a "Tovabb" aktiv,
 * a fizetesi oldal viszont visszadob, mert a kattintas nem mentette a megerositest. MI PIROSIT: ha a kattintas utan a vedo nem enged at; ha pont nelkul vagy mas mod mellett megis megerosit; ha a "Tovabb" aktiv,
 * amikor a vedo visszadobna.
 */
describe.each(PONTOS)("$nev: a kosarban mar all a mod", (pont) => {
  const ponttal = {
    opcio: pont.opcio,
    adat: { [pont.adatKulcs]: { id: "P1", name: "Proba pont" } },
  }

  it("a new browser: nothing is chosen until the click, and the click lets the buyer through without picking the point again", async () => {
    render(elem(pont, ponttal, EGY))
    await act(async () => undefined)
    expect(kijelolt()).toHaveLength(0)
    expect(gomb().disabled).toBe(true)
    expect(vedoAtengedi(pont.opcio, EGY)).toBe(false)

    fireEvent.click(pontRadio())
    await waitFor(() => expect(gomb().disabled).toBe(false))
    expect(vedoAtengedi(pont.opcio, EGY)).toBe(true)
    expect(setShippingMethod).not.toHaveBeenCalled()
  })

  it("after the quantity changed: the old choice does not count, the click confirms the NEW contents only", async () => {
    mentMegerositest(
      window.sessionStorage,
      "cart_1",
      pont.opcio,
      kosarTetelUjjlenyomat(EGY),
    )
    render(elem(pont, ponttal, KETTO))
    await act(async () => undefined)
    expect(kijelolt()).toHaveLength(0)
    expect(gomb().disabled).toBe(true)

    fireEvent.click(pontRadio())
    await waitFor(() => expect(gomb().disabled).toBe(false))
    expect(vedoAtengedi(pont.opcio, KETTO)).toBe(true)
    expect(vedoAtengedi(pont.opcio, EGY)).toBe(false)
  })

  it("the contents change while the step is open: the selection is cleared and can be clicked again", async () => {
    const { rerender } = render(elem(pont, ponttal, EGY))
    await act(async () => undefined)
    fireEvent.click(pontRadio())
    await waitFor(() => expect(gomb().disabled).toBe(false))

    rerender(elem(pont, ponttal, KETTO))
    await waitFor(() => expect(kijelolt()).toHaveLength(0))
    expect(gomb().disabled).toBe(true)

    fireEvent.click(pontRadio())
    await waitFor(() => expect(gomb().disabled).toBe(false))
    expect(vedoAtengedi(pont.opcio, KETTO)).toBe(true)
  })

  it("without a point in the cart the click confirms nothing: a point has to be chosen", async () => {
    render(elem(pont, { opcio: pont.opcio }, EGY))
    await act(async () => undefined)
    fireEvent.click(pontRadio())
    await act(async () => undefined)
    expect(gomb().disabled).toBe(true)
    expect(vedoAtengedi(pont.opcio, EGY)).toBe(false)
    expect(screen.getByTestId("shipping-valassz-pont-uzenet")).toBeTruthy()
  })

  it("with ANOTHER method in the cart the click confirms nothing", async () => {
    render(
      elem(
        pont,
        { opcio: "so-haz", adat: { [pont.adatKulcs]: { id: "P1" } } },
        EGY,
      ),
    )
    await act(async () => undefined)
    fireEvent.click(pontRadio())
    await act(async () => undefined)
    expect(gomb().disabled).toBe(true)
    expect(window.sessionStorage.length).toBe(0)
  })
})

/**
 * CSAK CSOMAGBOLTBA MEHETO KOSAR (barracuda 84299): a korabban valasztott GLS automata nem pont, mert a hatter a kartyas zarolas elott nem nezi ujra. MI PIROSIT: ha a katt az automatat megerositi.
 */
describe("GLS pickup point with a cart that fits parcel shops only", () => {
  const gls = PONTOS[1]!
  const modja = (type: string) => ({
    opcio: gls.opcio,
    adat: { gls_pickup_point: { id: "P1", name: "Proba pont", type } },
  })
  const rajzol = (type: string) =>
    render(
      <Shipping
        cart={kosar(modja(type), EGY)}
        availableShippingMethods={[mod(gls.opcio, gls.nev)]}
        glsOptions={[{ option_id: gls.opcio, heavy: false }]}
        csakCsomagbolt
      />,
    )

  it("a LOCKER left in the cart is not a point: the click confirms nothing and asks for a point", async () => {
    rajzol("parcel-locker")
    await act(async () => undefined)
    fireEvent.click(pontRadio())
    await act(async () => undefined)
    expect(gomb().disabled).toBe(true)
    expect(vedoAtengedi(gls.opcio, EGY)).toBe(false)
    expect(screen.getByTestId("shipping-valassz-pont-uzenet")).toBeTruthy()
  })

  it("a parcel SHOP in the cart is confirmed by the click", async () => {
    rajzol("parcel-shop")
    await act(async () => undefined)
    fireEvent.click(pontRadio())
    await waitFor(() => expect(gomb().disabled).toBe(false))
    expect(vedoAtengedi(gls.opcio, EGY)).toBe(true)
  })
})

describe("store pickup, then the contents change while the step is open", () => {
  const bolt = {
    ...mod("so-bolt", "Acropora uzlet"),
    service_zone: {
      fulfillment_set: { type: "pickup", location: { address: {} } },
    },
  } as unknown as HttpTypes.StoreCartShippingOption
  const elemBolt = (tetelek: unknown[]) => (
    <Shipping
      cart={kosar({ opcio: "so-bolt" }, tetelek)}
      availableShippingMethods={[bolt, mod("so-haz", "Házhoz")]}
    />
  )

  it("neither the store nor the pickup card stays selected", async () => {
    mentMegerositest(
      window.sessionStorage,
      "cart_1",
      "so-bolt",
      kosarTetelUjjlenyomat(EGY),
    )
    const { rerender, container } = render(elemBolt(EGY))
    const jelolt = () =>
      container.querySelectorAll('[role="radio"][aria-checked="true"]').length
    await waitFor(() => expect(jelolt()).toBeGreaterThan(0))

    rerender(elemBolt(KETTO))
    await waitFor(() => expect(jelolt()).toBe(0))
    expect(gomb().disabled).toBe(true)
  })
})
