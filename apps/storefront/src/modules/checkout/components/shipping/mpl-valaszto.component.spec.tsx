import { HttpTypes } from "@medusajs/types"
import { act, cleanup, render, screen } from "@testing-library/react"
import { fireEvent } from "@testing-library/dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const setShippingMethod = vi.fn()
const searchMplPickupPoints = vi.fn()

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "hu" }),
  usePathname: () => "/hu/checkout",
  useRouter: () => ({ push: vi.fn() }),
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
  searchMplPickupPoints: (...args: unknown[]) => searchMplPickupPoints(...args),
}))

import { megerositettKosar } from "@lib/util/szallitas-megerosites-teszt"
import Shipping from "./index"

afterEach(cleanup)
beforeEach(() => {
  setShippingMethod.mockReset()
  searchMplPickupPoints.mockReset()
})

const mod = (id: string, nev: string) =>
  ({
    id,
    name: nev,
    price_type: "flat",
    amount: 1990,
    insufficient_inventory: false,
    service_zone: { fulfillment_set: { type: "shipping" } },
  }) as unknown as HttpTypes.StoreCartShippingOption

const kosarNyers = (modok: unknown[] = []) =>
  ({
    id: "cart-1",
    email: "proba@example.com",
    shipping_address: { id: "a1", country_code: "hu" },
    billing_address: { id: "a2", country_code: "hu" },
    shipping_methods: modok,
    currency_code: "huf",
  }) as unknown as HttpTypes.StoreCart

const rajzol = (k = kosar(), rendelesre = false) =>
  render(
    <Shipping
      cart={k}
      rendelesre={rendelesre}
      availableShippingMethods={[
        mod("so-mpl-haz", "MPL házhozszállítás"),
        mod("so-mpl-pp", "MPL Postapont"),
        mod("so-mpl-auto", "MPL csomagautomata"),
      ]}
      mplOptions={[
        { option_id: "so-mpl-pp", kind: "postapont" },
        { option_id: "so-mpl-auto", kind: "locker" },
      ]}
      mplHomeOptions={[{ option_id: "so-mpl-haz" }]}
    />,
  )

const radio = (n: number) => screen.getAllByTestId("delivery-option-radio")[n]

const kosar = (...a: Parameters<typeof kosarNyers>) =>
  megerositettKosar(kosarNyers(...a))

/**
 * AZ MPL A SZÁLLÍTÁSI LÉPÉSBEN (0588e52b). MI PIROSIT:
 * - a sorok nem a szótár MPL-nevét és leírását mutatják; a házhoz és a Postapont nem a kimondott 1–2 munkanapot írja, vagy a zárt
 *   automata sora időt ígér, amit senki nem mondott ki;
 * - a Postapont vagy az automata nem nyit választót, vagy a házhozszállítás nyit;
 * - a keresés nem a mód azonosítójával megy (a fajtát a háttér a módból dönti el);
 * - a módra a böngésző adata megy az azonosító helyett;
 * - a kosárban álló pont nem látszik.
 */
describe("az MPL a szállítási lépésben", () => {
  it("a sorok az MPL saját nevével és leírásával állnak; idő a háznál és a Postapontnál", () => {
    rajzol()
    const sorok = screen.getAllByTestId("delivery-option-radio")
    expect(sorok[0].textContent).toContain("MPL házhozszállítás")
    expect(sorok[0].textContent).toContain("Kézbesítés a megadott címre")
    expect(sorok[1].textContent).toContain("Átvétel a választott Postaponton")
    expect(sorok[2].textContent).toContain("MPL csomagautomata")
    for (const sor of sorok.slice(0, 2))
      expect(sor.textContent).toContain("1–2 munkanap")
    expect(sorok[2].textContent).not.toMatch(/munkanap/)
  })

  // barracuda, 614870b9: rendelésre jövő tétel mellett egyik sor sem ígér napot, az érkezésről értesítést ír
  it("rendelésre jövő tételnél a ház és a Postapont sora nem ígér napot", () => {
    rajzol(kosar(), true)
    for (const sor of screen
      .getAllByTestId("delivery-option-radio")
      .slice(0, 2)) {
      expect(sor.textContent).not.toMatch(/munkanap/)
      expect(sor.textContent).toContain("az érkezésről értesítünk")
    }
  })

  it("a Postapont és az automata választót nyit, a házhozszállítás nem", () => {
    rajzol()
    fireEvent.click(radio(0))
    expect(screen.queryByTestId("mpl-valaszto")).toBeNull()
    fireEvent.click(radio(1))
    expect(screen.getByTestId("mpl-valaszto").textContent).toContain(
      "MPL átvételi pontok",
    )
    fireEvent.click(radio(2))
    expect(screen.getByTestId("mpl-valaszto")).toBeTruthy()
  })

  // a Posta API-nak nincs teljes listája: a háttér a pont irányítószámára kérdez újra, ezért az is megy, a név és a cím nem
  it("a mód azonosítójával keres, és a pont azonosítója meg az irányítószáma megy a módra", async () => {
    searchMplPickupPoints.mockResolvedValue({
      elerheto: true,
      pontok: [
        {
          id: "902",
          name: "MPL automata Allee",
          address: "1117 Budapest, Október 23. u. 8.",
          zip: "1117",
          city: "Budapest",
        },
      ],
      talalat: 1,
    })
    setShippingMethod.mockResolvedValue({ ok: true })
    rajzol()
    fireEvent.click(radio(2))
    // a Posta irányítószámra vagy településre keres, és a felirat ezt mondja
    expect(screen.getByTestId("mpl-valaszto").textContent).toContain(
      "Irányítószám vagy település",
    )
    fireEvent.change(screen.getByTestId("csomagpont-kereses"), {
      target: { value: "1117" },
    })
    await act(async () => {
      fireEvent.click(screen.getByTestId("csomagpont-kereses-gomb"))
    })
    expect(searchMplPickupPoints).toHaveBeenCalledWith("1117", "so-mpl-auto")
    const [pont] = await screen.findAllByTestId("csomagpont")
    await act(async () => {
      fireEvent.click(pont)
    })
    expect(setShippingMethod).toHaveBeenCalledWith({
      cartId: "cart-1",
      shippingMethodId: "so-mpl-auto",
      data: { mpl_pickup_point: { id: "902", zip: "1117" } },
    })
  })

  it("Packli nélkül a lista a betöltési hiba mondatát mondja, MPL-lel", async () => {
    searchMplPickupPoints.mockResolvedValue({
      elerheto: false,
      pontok: [],
      talalat: 0,
    })
    rajzol()
    fireEvent.click(radio(1))
    fireEvent.change(screen.getByTestId("csomagpont-kereses"), {
      target: { value: "2100" },
    })
    await act(async () => {
      fireEvent.click(screen.getByTestId("csomagpont-kereses-gomb"))
    })
    expect(screen.getByTestId("mpl-valaszto").textContent).toContain(
      "Nem sikerült betölteni az MPL pontokat.",
    )
  })

  it("a kosárban álló pont látszik", () => {
    rajzol(
      kosar([
        {
          id: "sm-1",
          shipping_option_id: "so-mpl-pp",
          data: {
            mpl_pickup_point: {
              id: "501",
              kind: "postapont",
              name: "Budapest 62 posta",
              address: "1062 Budapest, Teréz krt. 51.",
            },
          },
        },
      ]),
    )
    expect(screen.getByTestId("mpl-valaszto").textContent).toContain(
      "Budapest 62 posta",
    )
  })
})
