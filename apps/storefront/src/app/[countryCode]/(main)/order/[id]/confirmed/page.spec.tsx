import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

import { szerverFa } from "@lib/teszt/szerver-fa"

const adat = vi.hoisted(() => ({
  suti: undefined as string | undefined,
  vevo: null as { id: string } | null,
  rendelesek: {} as Record<string, unknown>,
  bolti: null as unknown,
  boltiKerdes: [] as string[],
}))
vi.mock("@lib/data/bolti-resz", () => ({
  retrievePickupState: async (id: string) => {
    adat.boltiKerdes.push(id)
    return adat.bolti
  },
}))
vi.mock("@lib/data/cookies", () => ({
  getRendelesMegtekintes: async () => adat.suti,
}))
vi.mock("@lib/data/customer", () => ({
  retrieveCustomer: async () => adat.vevo,
}))
vi.mock("@lib/data/orders", () => ({
  retrieveOrder: async (id: string) => {
    if (!adat.rendelesek[id]) throw new Error("nincs")
    return adat.rendelesek[id]
  },
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))
vi.mock("@modules/common/components/localized-client-link", () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))
vi.mock("@modules/order/templates/order-completed-template", () => ({
  default: ({
    order,
    par,
    parBolti,
    vendeg,
    boltiResz,
  }: {
    order: { email: string }
    par: { id: string } | null
    parBolti?: boolean
    vendeg?: boolean
    boltiResz?: { state: string } | null
  }) => (
    <div
      data-testid="reszletes"
      data-bolti={boltiResz?.state ?? ""}
      data-par={par?.id ?? ""}
      data-par-bolti={String(parBolti ?? false)}
      data-vendeg={String(vendeg ?? false)}
    >
      {order.email}
    </div>
  ),
}))

import { alairtMegtekintesSuti } from "@lib/util/rendeles-megtekintes"

import OrderConfirmedPage, { generateMetadata } from "./page"

afterEach(() => {
  cleanup()
  adat.suti = undefined
  adat.vevo = null
  adat.rendelesek = {}
  adat.bolti = null
  adat.boltiKerdes = []
  delete process.env.ORDER_VIEW_SECRET
})

/**
 * A VISSZAIGAZOLO LAP SZEMELYES ADATAI (audit P1/5). MI PIROSIT: ha az
 * azonosito egyedul megmutatja a reszleteket; ha a sajat suti vagy a sajat
 * bejelentkezett vevo nem latja; ha egy MASIK vevo latja; ha a par-rendeles
 * olyannak is megjelenik, akinek nincs ra joga.
 */
const rendeles = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  display_id: 50,
  email: "vevo@example.test",
  customer_id: "cus_1",
  ...extra,
})

const lap = async (id: string) =>
  render(
    await szerverFa(
      await OrderConfirmedPage({
        params: Promise.resolve({ id, countryCode: "hu" }),
      } as never),
    ),
  )

describe("a rendelés-visszaigazoló lap", () => {
  it("az azonosító egyedül a semleges oldalt adja: se köszönet, se rendelésszám, se e-mail-cím", async () => {
    adat.rendelesek = { order_A: rendeles("order_A") }
    await lap("order_A")
    expect(screen.getByTestId("order-not-shown")).toBeTruthy()
    expect(screen.queryByTestId("reszletes")).toBeNull()
    expect(document.body.textContent).not.toContain("vevo@example.test")
    expect(document.body.textContent).not.toContain("50")
    expect(document.body.textContent).not.toContain("Köszönjük")
  })

  it("a leadáskor kapott aláírt süti megnyitja a részleteket", async () => {
    process.env.ORDER_VIEW_SECRET = "proba-titok-nem-valodi"
    adat.suti = alairtMegtekintesSuti(["order_A"])!
    adat.rendelesek = { order_A: rendeles("order_A") }
    await lap("order_A")
    expect(screen.getByTestId("reszletes").textContent).toBe(
      "vevo@example.test",
    )
  })

  it("egy másik rendelésre szóló süti nem nyitja meg ezt", async () => {
    process.env.ORDER_VIEW_SECRET = "proba-titok-nem-valodi"
    adat.suti = alairtMegtekintesSuti(["order_B"])!
    adat.rendelesek = { order_A: rendeles("order_A") }
    await lap("order_A")
    expect(screen.queryByTestId("reszletes")).toBeNull()
  })

  it("a bejelentkezett tulajdonos süti nélkül is látja, egy másik vevő nem", async () => {
    adat.rendelesek = { order_A: rendeles("order_A") }
    adat.vevo = { id: "cus_1" }
    await lap("order_A")
    expect(screen.getByTestId("reszletes")).toBeTruthy()
    cleanup()
    adat.vevo = { id: "cus_masik" }
    await lap("order_A")
    expect(screen.queryByTestId("reszletes")).toBeNull()
    expect(screen.getByTestId("order-not-shown")).toBeTruthy()
  })

  // A VENDÉG BEJÁRATA (a „Rendelésem” oldal hiánylistája, 2026-11-05): a sablon megtudja, hogy a látogató nincs
  // bejelentkezve, mert csak neki kell a vendég lapra hivatkozás. MI PIROSIT: a bejelentkezetlen (süti) látogató
  // nem kap vendég-jelzőt, vagy a bejelentkezett kap.
  it("a sablon vendég-jelzőt kap a bejelentkezetlen látogatónak, a bejelentkezettnek nem", async () => {
    process.env.ORDER_VIEW_SECRET = "proba-titok-nem-valodi"
    adat.suti = alairtMegtekintesSuti(["order_A"])!
    adat.rendelesek = { order_A: rendeles("order_A") }
    await lap("order_A")
    expect(screen.getByTestId("reszletes").getAttribute("data-vendeg")).toBe(
      "true",
    )
    cleanup()
    adat.suti = undefined
    adat.vevo = { id: "cus_1" }
    await lap("order_A")
    expect(screen.getByTestId("reszletes").getAttribute("data-vendeg")).toBe(
      "false",
    )
  })

  it("a pár-rendelés csak akkor jelenik meg, ha az is a látogatóé", async () => {
    process.env.ORDER_VIEW_SECRET = "proba-titok-nem-valodi"
    const par = { acropora_pickup_order_id: "order_P" }
    adat.rendelesek = {
      order_A: rendeles("order_A", { metadata: par }),
      order_P: rendeles("order_P"),
    }
    adat.suti = alairtMegtekintesSuti(["order_A", "order_P"])!
    await lap("order_A")
    expect(screen.getByTestId("reszletes").getAttribute("data-par")).toBe(
      "order_P",
    )
    cleanup()
    adat.suti = alairtMegtekintesSuti(["order_A"])!
    await lap("order_A")
    expect(screen.getByTestId("reszletes").getAttribute("data-par")).toBe("")
  })

  // KÁRTYA d0d177a6: a valódi háttér a vendég rendelésolvasásában a `metadata`-t NEM adja vissza (2026-11-23, #109/#110), a
  // fenti teszt-dupla viszont adta, ezért nem bukott. MI PIROSIT: metadata nélkül, a leadáskor kapott sütivel a vegyes kosár
  // lapja nem kapja meg a párt (a kiszállított lap a boltit, a bolti a kiszállítottat), vagy rossz fajtát kap.
  it("metadata nélkül a süti nevezi meg a vegyes kosár párját, mindkét lapon", async () => {
    process.env.ORDER_VIEW_SECRET = "proba-titok-nem-valodi"
    adat.rendelesek = {
      order_SHIP: rendeles("order_SHIP"),
      order_PICK: rendeles("order_PICK"),
    }
    adat.suti = alairtMegtekintesSuti(["order_SHIP", "order_PICK"])!
    await lap("order_SHIP")
    expect(screen.getByTestId("reszletes").getAttribute("data-par")).toBe(
      "order_PICK",
    )
    expect(screen.getByTestId("reszletes").getAttribute("data-par-bolti")).toBe(
      "true",
    )
    cleanup()
    await lap("order_PICK")
    expect(screen.getByTestId("reszletes").getAttribute("data-par")).toBe(
      "order_SHIP",
    )
    expect(screen.getByTestId("reszletes").getAttribute("data-par-bolti")).toBe(
      "false",
    )
  })

  /*
    A VEGYES KOSAR HIANYZO BOLTI RESZE (a4be01b3). MI PIROSIT: a lap nem adja
    at a hatter allapotat a sablonnak; a meglevo parnal megis kerdez; a
    letrejott bolti rendelest a tulajdonos nem kapja parkent; a meg be nem
    bovitett sutivel az idegen-or kimarad.
  */
  const bejelentkezett = () => {
    process.env.ORDER_VIEW_SECRET = "proba-titok-nem-valodi"
    adat.suti = alairtMegtekintesSuti(["order_A"])!
    adat.rendelesek = { order_A: rendeles("order_A") }
  }

  it.each(["preparing", "contact"])(
    "a hiányzó bolti rész (%s) a sablonhoz jut, vendégnél is",
    async (state) => {
      bejelentkezett()
      adat.bolti = { state, items: [] }
      await lap("order_A")
      expect(screen.getByTestId("reszletes").getAttribute("data-bolti")).toBe(
        state,
      )
      expect(screen.getByTestId("reszletes").getAttribute("data-par")).toBe("")
    },
  )

  // barracuda, #1273: a hiba nem "nincs bolti resz", mert akkor a lap teljesnek latszana es nem figyelne tovabb
  it("hibás lekérdezésnél (már elsőre is) a sablon ismeretlen állapotot kap", async () => {
    bejelentkezett()
    adat.bolti = null
    await lap("order_A")
    expect(screen.getByTestId("reszletes").getAttribute("data-bolti")).toBe(
      "unknown",
    )
  })

  it("ismert párnál nem kérdez rá a bolti részre", async () => {
    bejelentkezett()
    adat.suti = alairtMegtekintesSuti(["order_A", "order_P"])!
    adat.rendelesek.order_P = rendeles("order_P")
    await lap("order_A")
    expect(adat.boltiKerdes).toEqual([])
    expect(screen.getByTestId("reszletes").getAttribute("data-bolti")).toBe("")
  })

  it("idegennek a bolti részt sem kérdezi le", async () => {
    adat.rendelesek = { order_A: rendeles("order_A") }
    await lap("order_A")
    expect(adat.boltiKerdes).toEqual([])
  })

  it("a létrejött bolti rendelés a tulajdonosnak azonnal pár", async () => {
    adat.vevo = { id: "cus_1" }
    adat.rendelesek = {
      order_A: rendeles("order_A"),
      order_B: rendeles("order_B"),
    }
    adat.bolti = { state: "done", order_id: "order_B" }
    await lap("order_A")
    const sablon = screen.getByTestId("reszletes")
    expect(sablon.getAttribute("data-par")).toBe("order_B")
    expect(sablon.getAttribute("data-par-bolti")).toBe("true")
    expect(sablon.getAttribute("data-bolti")).toBe("")
  })

  it("a vendég a még be nem bővített sütivel a kész jelzést kapja, a párt még nem", async () => {
    bejelentkezett()
    adat.rendelesek.order_B = rendeles("order_B")
    adat.bolti = { state: "done", order_id: "order_B" }
    await lap("order_A")
    const sablon = screen.getByTestId("reszletes")
    expect(sablon.getAttribute("data-par")).toBe("")
    expect(sablon.getAttribute("data-bolti")).toBe("done")
  })

  it("a nem létező, az idegen és a lejárt rendelés ugyanazt az oldalt adja", async () => {
    await lap("order_nincs")
    const nemLetezo = document.body.innerHTML
    cleanup()
    adat.rendelesek = { order_A: rendeles("order_A") }
    await lap("order_A")
    expect(document.body.innerHTML).toBe(nemLetezo)
  })

  it("a látogatónak Belépés a fiókhoz, a belépett vevőnek Rendeléseim; mindkettőnek Rendelés megtekintése és Kapcsolat", async () => {
    await lap("order_nincs")
    expect(
      screen.getByRole("link", { name: "Belépés" }).getAttribute("href"),
    ).toBe("/account")
    // a guest whose view cookie ran out reaches the order with its number and their address (the sign-in would not help)
    expect(
      screen
        .getByRole("link", { name: "Rendelés megtekintése" })
        .getAttribute("href"),
    ).toBe("/rendeles-megtekintese")
    expect(
      screen.getByRole("link", { name: "Kapcsolat" }).getAttribute("href"),
    ).toBe("/elerhetosegek")
    cleanup()
    adat.vevo = { id: "cus_1" }
    await lap("order_nincs")
    expect(
      screen.getByRole("link", { name: "Rendeléseim" }).getAttribute("href"),
    ).toBe("/account/orders")
  })

  // the description travels into link previews, for a made-up id too: it must not say that an order was placed
  it("a lap leírása nem állítja, hogy rendelés történt", async () => {
    const meta = await generateMetadata({
      params: Promise.resolve({ id: "order_nincs", countryCode: "hu" }),
    } as never)
    expect(meta.description).not.toMatch(/sikeres|leadtad|köszönjük/i)
  })

  it("a lap címe és a semleges oldal a lap nyelvén áll", async () => {
    const params = (countryCode: string) =>
      ({ params: Promise.resolve({ id: "order_A", countryCode }) }) as never
    expect((await generateMetadata(params("hu"))).title).toBe(
      "Rendelés visszaigazolása",
    )
    expect((await generateMetadata(params("en-hu"))).title).toBe(
      "Order confirmation",
    )
    adat.rendelesek = { order_A: rendeles("order_A") }
    render(await szerverFa(await OrderConfirmedPage(params("en-hu"))))
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "We cannot show this order here",
    )
    expect(document.body.textContent).not.toContain("vevo@example.test")
  })
})
