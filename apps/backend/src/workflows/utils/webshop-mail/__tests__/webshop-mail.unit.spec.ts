import { renderOrderPlacedMail, type MailOrder } from "../order-placed-mail"
import { cardLast4Of, renderRefundMail } from "../refund-mail"
import {
  type LoadedOrder,
  type LoadedPayment,
  legalVersionOf,
  prepareOrderPlacedMail,
  prepareRefundMail,
} from "../prepare"
import { operationsOrSkip, sendShopMail } from "../send"
import { PARENT_CART_METADATA_KEY, PICKUP_CART_METADATA_KEY } from "../../split-completion"

// the guard (acrobot 75952): a shop without `ACROPORA_SHOP_ENV=production` and without a redirect sends nothing; these tests are about the mail itself, so they run as the production shop (the guard has its own tests in `mail-redirect.unit.spec.ts`)
const SHOP_ENV_BEFORE = process.env.ACROPORA_SHOP_ENV
beforeAll(() => {
  process.env.ACROPORA_SHOP_ENV = "production"
})
afterAll(() => {
  if (SHOP_ENV_BEFORE === undefined) delete process.env.ACROPORA_SHOP_ENV
  else process.env.ACROPORA_SHOP_ENV = SHOP_ENV_BEFORE
})

/**
 * THE SHOP'S ORDER AND REFUND MAILS (acrobot 26284).
 *
 * What must fail: a mixed cart mailed twice, or once without its second
 * order; the pickup half mailing on its own; a tracking number promised; an
 * amount not in forint or not Medusa's; a catalogue title reaching the HTML
 * unescaped; a card's digits invented, or read from the payment before the
 * session; a refund mail for cash on delivery; the newest refund not the one
 * mailed; a mail without its idempotency key; anything sent while switched off.
 */
const NBSP = " "
const ft = (n: string) => `${n.replace(/ /g, NBSP)} Ft`

const shipped: MailOrder = {
  display_id: 37,
  items: [{ title: "Hanna HI780-25 pH reagens", quantity: 1, total: 10500 }],
  shipping: [{ name: "GLS házhozszállítás", amount: 3500 }],
  total: 14000,
  payment: "ONLINE_CARD",
  pickup: false,
}
const pickup: MailOrder = {
  display_id: 38,
  items: [{ title: "Mithrax sculptus", quantity: 1, total: 8500 }],
  shipping: [{ name: "Személyes átvétel", amount: 0 }],
  total: 8500,
  payment: "ONLINE_CARD",
  pickup: true,
}

describe("the order confirmation", () => {
  it("one order: its lines, shipping and total in forint, the payment named", () => {
    const mail = renderOrderPlacedMail([shipped])
    expect(mail.subject).toBe("Rendelésed visszaigazolása (#37)")
    expect(mail.text).toContain(`Hanna HI780-25 pH reagens × 1: ${ft("10 500")}`)
    expect(mail.text).toContain(`Szállítás: GLS házhozszállítás, ${ft("3 500")}`)
    expect(mail.text).toContain(`Fizetendő: ${ft("14 000")}`)
    expect(mail.text).toContain("Fizetés: Bankkártya")
    expect(mail.text).not.toContain("két rendelés")
  })

  // MI PIROSÍT: ha a levél követési számot ígérne (Foxpost prompt, 11. pont)
  it("promises no tracking number, says when there will be one", () => {
    const mail = renderOrderPlacedMail([shipped])
    expect(mail.text).toContain("A csomagszámot a csomag feladása után küldjük.")
    expect(mail.text).not.toMatch(/követési szám(ot)? (küld|elküld)|nyomon követheted|tracking/i)
  })

  // A15: "we pack your order" would promise the parcel before the money has arrived
  it("a shipped order paid by bank transfer is packed after the payment, not at once", () => {
    const text = renderOrderPlacedMail([{ ...shipped, payment: "BANK_TRANSFER" }]).text
    expect(text).toContain("A rendelésedet a befizetés beérkezése után állítjuk össze. A csomagszámot a csomag feladása után küldjük.")
    expect(text).not.toContain("Összekészítjük a rendelésedet.")
  })

  it("a transfer order alongside a card order: the generic sentence plus the transfer one; a pickup transfer order changes nothing", () => {
    const both = renderOrderPlacedMail([shipped, { ...shipped, display_id: 39, payment: "BANK_TRANSFER" }]).text
    expect(both).toContain("Összekészítjük a rendelésedet. A csomagszámot a csomag feladása után küldjük.")
    expect(both).toContain("Az előre utalással fizetett rendelést a befizetés beérkezése után állítjuk össze.")
    const pickupTransfer = renderOrderPlacedMail([shipped, { ...pickup, payment: "BANK_TRANSFER" }]).text
    expect(pickupTransfer).toContain("Összekészítjük a rendelésedet. A csomagszámot a csomag feladása után küldjük.")
    expect(pickupTransfer).not.toContain("a befizetés beérkezése után állítjuk össze")
  })

  it("a mixed cart: one mail, both orders, the shipped one first, the sum", () => {
    const mail = renderOrderPlacedMail([shipped, pickup])
    expect(mail.subject).toBe("Rendeléseid visszaigazolása (#37 és #38)")
    expect(mail.text.indexOf("Rendelés #37")).toBeLessThan(mail.text.indexOf("Rendelés #38 (átvétel a boltban)"))
    expect(mail.text).toContain("két rendelés lett belőle")
    expect(mail.text).toContain("egy lépésben")
    expect(mail.text).toContain(`Összesen: ${ft("22 500")}`)
    expect(mail.text).toContain("Az élő állatos rendelést a boltban veszed át.")
  })

  it("cash on delivery and pay at store say how they are paid", () => {
    expect(renderOrderPlacedMail([{ ...shipped, payment: "COD" }]).text).toContain("a csomag átvételekor fizeted")
    expect(renderOrderPlacedMail([{ ...pickup, payment: "PAY_AT_STORE" }]).text).toContain("a boltban, átvételkor")
  })

  // bb3a6bd5: the proforma comes from the OS by a button, with Balázs's 8-day deadline
  it("prepayment by bank transfer says the proforma comes by email, 8 days, and the order waits for the money", () => {
    const text = renderOrderPlacedMail([{ ...shipped, payment: "BANK_TRANSFER" }]).text
    expect(text).toContain("banki átutalással")
    expect(text).toContain("8 napos fizetési határidővel")
    expect(text).toContain("a befizetés beérkezése után teljesítjük")
    expect(text).toContain("Előre utalás")
  })

  it("a catalogue title is escaped in the HTML", () => {
    const mail = renderOrderPlacedMail([
      { ...shipped, items: [{ title: '<img src=x onerror="a">', quantity: 1, total: 1 }] },
    ])
    expect(mail.html).not.toContain("<img")
    expect(mail.html).toContain("&lt;img")
  })
})

describe("the card's last four digits", () => {
  // the shapes measured on stage (acrobot 26288)
  const expanded = { payment_method: { card: { brand: "visa", last4: "4242" } } }
  const string = { payment_method: "pm_123" }

  it("the session first, then the payment; a pm_ string is no card", () => {
    expect(cardLast4Of([expanded, string])).toBe("4242")
    expect(cardLast4Of([string, { payment_method: { card: { last4: "1881" } } }])).toBe("1881")
    expect(cardLast4Of([string, string])).toBeNull()
    expect(cardLast4Of([null, undefined])).toBeNull()
  })

  // MI PIROSÍT: ha a fizetés adatát olvasná előbb (a /capture után az már szöveg, de egy régebbi objektum lehet)
  it("prefers the session even when both carry a card", () => {
    expect(
      cardLast4Of([{ payment_method: { card: { last4: "1111" } } }, { payment_method: { card: { last4: "2222" } } }])
    ).toBe("1111")
  })
})

describe("the refund notice", () => {
  it("names the amount, the card when known, and no date", () => {
    const mail = renderRefundMail({ display_id: 36, amount: 2000, refunded_total: 2000, last4: "4242" })
    expect(mail.subject).toBe("Visszatérítés a #36 rendelésedről")
    expect(mail.text).toContain(`Visszatérítettünk ${ft("2 000")} összeget a 4242 végű kártyádra a #36 rendelésedről.`)
    expect(mail.text).toContain("A jóváírás ideje a bankodtól függ.")
    expect(mail.text).not.toContain("eddig visszatérített")
  })

  it("without the digits it names no card; a second refund shows the running total", () => {
    const mail = renderRefundMail({ display_id: 36, amount: 8000, refunded_total: 10000, last4: null })
    expect(mail.text).toContain("a kártyádra, amellyel fizettél")
    expect(mail.text).not.toMatch(/\d{4} végű/)
    expect(mail.text).toContain(`Ebből a rendelésből eddig visszatérített összeg: ${ft("10 000")}`)
  })
})

const order = (id: string, display: number, over: Partial<LoadedOrder> = {}): LoadedOrder => ({
  id,
  display_id: display,
  email: "vevo@example.test",
  items: [],
  shipping: [],
  total: 1000,
  payment: "ONLINE_CARD",
  ...over,
})

describe("when the order confirmation goes", () => {
  const deps = (metadata: Record<string, unknown> | null, orderIds = ["order_ship", "order_pick"]) => {
    const completeSplit = jest.fn(async () => ({ order_ids: orderIds }))
    return {
      completeSplit,
      deps: {
        cartOf: async () => ({ id: "cart_1", metadata }),
        completeSplit,
        orderOfCart: async (): Promise<string | null> => "order_ship",
        markWithoutPickup: async () => {},
        withSplitLock: async <T>(_cartId: string, job: () => Promise<T>): Promise<T> => job(),
        shippedOrderOf: async () => ({ without_pickup: false, called_off: false }),
        sharedHoldOf: async (): Promise<{ total: number; own: number } | null> => null,
        loadOrder: async (id: string) =>
          ({ order_ship: order("order_ship", 37), order_pick: order("order_pick", 38), order_1: order("order_1", 36) })[
            id
          ] ?? null,
      },
    }
  }

  it("a plain order: one mail, keyed by the order", async () => {
    const { deps: d, completeSplit } = deps(null)
    const result = await prepareOrderPlacedMail("order_1", d)
    expect(result).toMatchObject({
      action: "send",
      mail: { to: "vevo@example.test", template: "order-placed", idempotency_key: "order-placed:order_1" },
    })
    expect(completeSplit).not.toHaveBeenCalled()
  })

  // MI PIROSÍT: ha a bolti alrendelés saját levelet küldene (két levél egy kosárra)
  it("the pickup half of a split sends nothing", async () => {
    const { deps: d } = deps({ [PARENT_CART_METADATA_KEY]: "cart_0" })
    expect(await prepareOrderPlacedMail("order_pick", d)).toEqual({ action: "skip", reason: "pickup_half" })
  })

  it("the shipped half finishes the split first, then mails both, shipped first", async () => {
    const { deps: d, completeSplit } = deps({ [PICKUP_CART_METADATA_KEY]: "cart_2" }, ["order_pick", "order_ship"])
    const result = await prepareOrderPlacedMail("order_ship", d)
    expect(completeSplit).toHaveBeenCalledWith("cart_1")
    expect(result.action).toBe("send")
    const mail = (result as { mail: { content: { subject: string; text: string } } }).mail
    expect(mail.content.subject).toBe("Rendeléseid visszaigazolása (#37 és #38)")
    expect(mail.content.text).toContain("Rendelés #38 (átvétel a boltban)")
  })

  /*
    Card 9bd4da02: the pickup order could not be made at placement. What turns it red: the letter saying only the shipped
    part is held, or nothing of the animal; the pickup letter not going when it is made later, going under a key that
    can send it twice, or going for a called-off order; a pickup made in between named twice.
  */
  describe("the pickup order that could not be made at placement", () => {
    const pendingSplit = (over: Record<string, unknown> = {}) => {
      const marked: string[] = []
      const locked: string[] = []
      const { deps: base } = deps({ [PICKUP_CART_METADATA_KEY]: "cart_2" })
      return {
        marked,
        locked,
        deps: {
          ...base,
          completeSplit: async () => ({ order_ids: ["order_ship"], pending_pickup_cart_id: "cart_2" }),
          orderOfCart: async (): Promise<string | null> => null,
          markWithoutPickup: async (id: string) => {
            marked.push(id)
          },
          withSplitLock: async <T>(cartId: string, job: () => Promise<T>): Promise<T> => {
            locked.push(cartId)
            return job()
          },
          // the payment's own part, not the order's total (an edited order)
          sharedHoldOf: async (): Promise<{ total: number; own: number } | null> => ({ total: 4000, own: 900 }),
          ...over,
        },
      }
    }
    const sent = (result: unknown) =>
      (result as { mail: { idempotency_key: string; content: { subject: string; text: string }; render: { facts: Record<string, any> } } }).mail

    it("says the whole shared hold with both parts and that the pickup part is still being made", async () => {
      const { deps: d, marked, locked } = pendingSplit()
      const mail = sent(await prepareOrderPlacedMail("order_ship", d))
      expect(mail.content.text).toContain(
        `A kártyádon most zároltuk a teljes összeget: ${ft("4 000")}, ebből a kiszállítandó rész ${ft("900")}, a bolti átvételes rész ${ft("3 100")}.`
      )
      expect(mail.content.text).toContain("A bolti átvételes (élő állatos) rész rendelése még készül, arról külön visszaigazolást küldünk.")
      expect(mail.render.facts.pickup_pending).toEqual({ held_total: 4000, shipped_part: 900 })
      expect(marked).toEqual(["order_ship"])
      expect(locked).toEqual(["cart_1"])
    })

    it("without a shared card it names no amounts, only the pickup part to come", async () => {
      const { deps: d } = pendingSplit({ sharedHoldOf: async () => null })
      const mail = sent(await prepareOrderPlacedMail("order_ship", d))
      expect(mail.content.text).not.toContain("teljes összeget")
      expect(mail.content.text).toContain("arról külön visszaigazolást küldünk")
      expect(mail.render.facts.pickup_pending).toEqual({})
    })

    it("a pickup order made in between is named here, and nothing is marked", async () => {
      const { deps: d, marked } = pendingSplit({ orderOfCart: async () => "order_pick" })
      const mail = sent(await prepareOrderPlacedMail("order_ship", d))
      expect(mail.content.subject).toBe("Rendeléseid visszaigazolása (#37 és #38)")
      expect(mail.render.facts.pickup_pending).toBeUndefined()
      expect(marked).toEqual([])
    })

    it.each([
      ["the mark cannot be saved", { markWithoutPickup: async () => Promise.reject(new Error("db")) }],
      ["the lock is not given", { withSplitLock: async () => Promise.reject(new Error("Timed-out acquiring lock")) }],
    ])("the letter still goes, promising no second one, when %s", async (_name, over) => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
      const { deps: d } = pendingSplit(over)
      const mail = sent(await prepareOrderPlacedMail("order_ship", d))
      expect(mail.content.subject).toBe("Rendelésed visszaigazolása (#37)")
      expect(mail.content.text).not.toContain("külön visszaigazolást")
      expect(mail.render.facts.pickup_pending).toBeUndefined()
      expect(warn).toHaveBeenCalled()
      warn.mockRestore()
    })

    it("the letter still goes, without amounts, when the hold cannot be read", async () => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
      const { deps: d } = pendingSplit({ sharedHoldOf: async () => Promise.reject(new Error("read failed")) })
      const mail = sent(await prepareOrderPlacedMail("order_ship", d))
      expect(mail.content.text).not.toContain("teljes összeget")
      expect(mail.content.text).toContain("arról külön visszaigazolást küldünk")
      expect(mail.render.facts.pickup_pending).toEqual({})
      warn.mockRestore()
    })

    const lateDeps = (parent: { without_pickup: boolean; called_off: boolean }) => ({
      ...deps({ [PARENT_CART_METADATA_KEY]: "cart_1" }).deps,
      shippedOrderOf: async () => parent,
    })

    it("the pickup order made later sends its own confirmation, under one key however often it is asked", async () => {
      const d = lateDeps({ without_pickup: true, called_off: false })
      const first = sent(await prepareOrderPlacedMail("order_pick", d))
      const again = sent(await prepareOrderPlacedMail("order_pick", d))
      expect([first.idempotency_key, again.idempotency_key]).toEqual(["order-placed-pickup:order_pick", "order-placed-pickup:order_pick"])
      expect(first.content.text).toContain("Elkészült a bolti átvételes (élő állatos) rész rendelése is.")
      expect(first.content.text).toContain("A fizetése a korábban zárolt összegből történik, új zárolás nincs.")
      expect(first.content.text).not.toContain("zároltuk")
      expect(first.render.facts.pickup_followup).toEqual({ shared_card: true })
      expect(first.render.facts.orders).toMatchObject([{ display_id: 38, pickup: true }])
    })

    it.each([
      ["the shipped letter named it", { without_pickup: false, called_off: false }, "pickup_half"],
      ["the shipped order is called off", { without_pickup: true, called_off: true }, "parent_called_off"],
    ])("sends nothing when %s", async (_name, parent, reason) => {
      expect(await prepareOrderPlacedMail("order_pick", lateDeps(parent))).toEqual({ action: "skip", reason })
    })
  })

  // MI PIROSÍT: ha az OS újraküldése (Feldolgozásra vár sor) a régi kulcson menne, és így elnyelné a modul
  it("a resend from the OS is a new key on the same confirmation", async () => {
    const { deps: d } = deps(null)
    const result = await prepareOrderPlacedMail("order_1", d, 1759680000000)
    expect(result).toMatchObject({
      action: "send",
      mail: { template: "order-placed", idempotency_key: "order-placed:order_1:resend:1759680000000" },
    })
  })

  /*
    A15 (card aba7120c): A CEGES VASARLAS CEGE ES ADOSZAMA A LEVELBEN. MI PIROSIT: egy magan vasarlas kerese kap `buyer_company` kulcsot
    (a kerese mar nem az, ami volt); a ceges nem kapja meg; a bolt sajat szovege nem nevezi a cegat es az adoszamot; a ket szoveg
    (bolt, OS) mondata elter; a levelet visszatartja egy hibas olvasas; az adoszam nelkuli ceg "adoszam: null"-t ir.
  */
  describe("the company of a company purchase (A15)", () => {
    const withCompany = (company: { name: string; tax_number: string | null } | null | "throws") => {
      const { deps: d } = deps(null)
      return {
        ...d,
        buyerCompany: async () => {
          if (company === "throws") throw new Error("read failed")
          return company
        },
      }
    }
    const factsOf = (result: Awaited<ReturnType<typeof prepareOrderPlacedMail>>) =>
      (result as { mail: { render: { facts: Record<string, unknown> } } }).mail.render.facts
    const textOf = (result: Awaited<ReturnType<typeof prepareOrderPlacedMail>>) =>
      (result as { mail: { content: { text: string; html: string } } }).mail.content

    it("a company purchase: the key in the request, the sentence in the built-in text and html", async () => {
      const result = await prepareOrderPlacedMail("order_1", withCompany({ name: "Teszt Kft.", tax_number: "12345676-2-13" }))
      expect(factsOf(result).buyer_company).toEqual({ name: "Teszt Kft.", tax_number: "12345676-2-13" })
      expect(textOf(result).text).toContain("Számlázási adatok: Teszt Kft., adószám: 12345676-2-13.")
      expect(textOf(result).html).toContain("Számlázási adatok: Teszt Kft., adószám: 12345676-2-13.")
    })

    it("a private purchase: no key at all (the request is what it was) and no sentence", async () => {
      const result = await prepareOrderPlacedMail("order_1", withCompany(null))
      expect("buyer_company" in factsOf(result)).toBe(false)
      expect(textOf(result).text).not.toContain("Számlázási adatok")
      // and without the dependency (an older caller), the same
      const plain = await prepareOrderPlacedMail("order_1", deps(null).deps)
      expect("buyer_company" in factsOf(plain)).toBe(false)
    })

    it("a company read that throws does not hold the mail back: the confirmation goes, without the key and the sentence", async () => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
      try {
        const result = await prepareOrderPlacedMail("order_1", withCompany("throws"))
        expect((result as { action: string }).action).toBe("send")
        expect("buyer_company" in factsOf(result)).toBe(false)
        expect(textOf(result).text).not.toContain("Számlázási adatok")
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("order_1"))
      } finally {
        warn.mockRestore()
      }
    })

    it("a company read that throws before returning a promise does not hold the mail back either", async () => {
      const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
      try {
        const { deps: d } = deps(null)
        const result = await prepareOrderPlacedMail("order_1", {
          ...d,
          buyerCompany: (() => {
            throw new Error("read failed before a promise")
          }) as unknown as () => Promise<null>,
        })
        expect((result as { action: string }).action).toBe("send")
        expect("buyer_company" in factsOf(result)).toBe(false)
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("order_1: the buyer company read failed"))
      } finally {
        warn.mockRestore()
      }
    })

    it("a company without a tax number: the name alone", async () => {
      const result = await prepareOrderPlacedMail("order_1", withCompany({ name: "Teszt Kft.", tax_number: null }))
      expect(textOf(result).text).toContain("Számlázási adatok: Teszt Kft.\n")
      expect(textOf(result).text).not.toContain("adószám")
    })

    it("the company's name is escaped in the html", async () => {
      const result = await prepareOrderPlacedMail("order_1", withCompany({ name: "A <b>&</b> Kft.", tax_number: null }))
      expect(textOf(result).html).toContain("Számlázási adatok: A &lt;b&gt;&amp;&lt;/b&gt; Kft.")
      expect(textOf(result).html).not.toContain("<b>&</b>")
    })

    it("a mixed cart names the company once, after both orders", async () => {
      const { deps: d } = deps({ [PICKUP_CART_METADATA_KEY]: "cart_2" }, ["order_pick", "order_ship"])
      const result = await prepareOrderPlacedMail("order_ship", { ...d, buyerCompany: async () => ({ name: "Teszt Kft.", tax_number: "12345676-2-13" }) })
      const text = textOf(result).text
      expect(text.match(/Számlázási adatok/g)).toHaveLength(1)
      expect(text.indexOf("Rendelés #38")).toBeLessThan(text.indexOf("Számlázási adatok"))
      // after the orders, BEFORE the closing sentences (the next step and the pickup line)
      expect(text.indexOf("Számlázási adatok")).toBeLessThan(text.indexOf("Összekészítjük a rendelésedet"))
      expect(text.indexOf("Számlázási adatok")).toBeLessThan(text.indexOf("Az élő állatos rendelést a boltban veszed át."))
    })
  })

  /*
    V2.6 (f4e4832b): az OS a rendeles elo allat fajtaibol epiti az akklimatizacios
    szakaszt. MI PIROSIT: ha a fajtak nem jutnak el a renderelesi keresig; ha a
    beepitett (nem OS-renderelt) szoveg a fajtak miatt megvaltozik.
  */
  it("the render request carries each order's livestock kinds, and the built-in text is the same without them", async () => {
    const base = {
      cartOf: async () => ({ id: "cart_1", metadata: null }),
      completeSplit: async () => ({ order_ids: [] }),
      loadOrder: async () => order("order_1", 36),
    }
    const plain = await prepareOrderPlacedMail("order_1", base)
    const asked = jest.fn(async () => ["FISH", "CORAL"] as ("FISH" | "CORAL")[])
    const kinds = await prepareOrderPlacedMail("order_1", { ...base, livestockKinds: asked })
    expect(plain.action).toBe("send")
    expect(kinds.action).toBe("send")
    const mailOf = (result: unknown) =>
      (result as { mail: { content: unknown; render: { facts: { orders: { livestock_kinds?: string[] }[] } } } }).mail
    expect(asked).toHaveBeenCalledWith("order_1")
    expect(mailOf(kinds).render.facts.orders[0].livestock_kinds).toEqual(["FISH", "CORAL"])
    // a webshop without the dependency (and an OS that has not asked for it) sends no key at all
    expect("livestock_kinds" in mailOf(plain).render.facts.orders[0]).toBe(false)
    expect(mailOf(kinds).content).toEqual(mailOf(plain).content)
  })

  // MI PIROSÍT: ha egy hibás fajta-olvasás (elutasító promise VAGY a promise előtti szinkron dobás) visszatartja a
  // visszaigazolót (barracuda, #865): a levél megy, a hibás rendelés fajtái nélkül, a többi rendelésé megmarad
  it("a livestock-kinds read that throws does not hold the mail back, async or sync", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
    try {
      const { deps: base } = deps(null)
      const kindsOfMail = (result: unknown) =>
        (result as { mail: { render: { facts: { orders: { livestock_kinds?: string[] }[] } } } }).mail.render.facts.orders
      const rejects = await prepareOrderPlacedMail("order_1", { ...base, livestockKinds: async () => Promise.reject(new Error("read failed")) })
      expect(rejects.action).toBe("send")
      expect("livestock_kinds" in kindsOfMail(rejects)[0]).toBe(false)
      const throwsSync = await prepareOrderPlacedMail("order_1", {
        ...base,
        livestockKinds: (() => {
          throw new Error("read failed before a promise")
        }) as unknown as () => Promise<("FISH" | "CORAL")[]>,
      })
      expect(throwsSync.action).toBe("send")
      expect("livestock_kinds" in kindsOfMail(throwsSync)[0]).toBe(false)
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("order_1: the livestock kinds read failed"))
    } finally {
      warn.mockRestore()
    }
  })

  it("a split: one order's failed kinds read leaves the other order's kinds in the mail", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {})
    try {
      const d = {
        cartOf: async () => ({ id: "cart_1", metadata: { [PICKUP_CART_METADATA_KEY]: "cart_2" } as Record<string, unknown> }),
        completeSplit: async () => ({ order_ids: ["order_pick"] }),
        loadOrder: async (id: string) => (id === "order_pick" ? order("order_pick", 38) : order("order_ship", 37)),
        livestockKinds: async (id: string) => {
          if (id === "order_ship") throw new Error("read failed")
          return ["CORAL"] as "CORAL"[]
        },
      }
      const result = await prepareOrderPlacedMail("order_ship", d)
      expect(result.action).toBe("send")
      const orders = (result as { mail: { render: { facts: { orders: { display_id: number; livestock_kinds?: string[] }[] } } } }).mail.render
        .facts.orders
      expect(orders.map((o) => [o.display_id, o.livestock_kinds])).toEqual([
        [37, undefined],
        [38, ["CORAL"]],
      ])
    } finally {
      warn.mockRestore()
    }
  })

  // MI PIROSÍT: ha a vegyes kosár bolti fele a szállított fél fajtáit kapná (két rendelés, két külön lista)
  it("a split asks for each order's kinds on its own", async () => {
    const kindsOf = jest.fn(async (id: string) => (id === "order_pick" ? (["CORAL"] as "CORAL"[]) : []))
    const d = {
      cartOf: async () => ({ id: "cart_1", metadata: { [PICKUP_CART_METADATA_KEY]: "cart_2" } as Record<string, unknown> }),
      completeSplit: async () => ({ order_ids: ["order_pick"] }),
      loadOrder: async (id: string) => (id === "order_pick" ? order("order_pick", 38) : order("order_ship", 37)),
      livestockKinds: kindsOf,
    }
    const result = await prepareOrderPlacedMail("order_ship", d)
    const orders = (result as { mail: { render: { facts: { orders: { display_id: number; livestock_kinds?: string[] }[] } } } }).mail.render
      .facts.orders
    expect(orders.map((o) => [o.display_id, o.livestock_kinds])).toEqual([
      [37, []],
      [38, ["CORAL"]],
    ])
  })

  /*
    P0 #2 (acrobot 36693): a level jogi szoveget az OS adja, a kosar ASZF-
    elfogadasanak VERZIOJA szerint. MI PIROSIT: ha a kosar rekordjanak verzioja
    nem jutna el a renderelesi keresig; ha rekord nelkuli kosarra kitalalt
    verzio kerulne; ha a bolti alrendeles kosara masik verziot adhatna.
  */
  it("the render request carries the legal version the cart accepted", async () => {
    const record = { idopont: "2026-10-27T08:00:00.000Z", verzio: "unas-shop-2026-09-29", dokumentum: "x" }
    const { deps: d } = deps({ aszf_elfogadas: record })
    const result = await prepareOrderPlacedMail("order_1", d)
    const facts = (result as { mail: { render: { facts: { legal_version: unknown } } } }).mail.render.facts
    expect(facts.legal_version).toBe("unas-shop-2026-09-29")
  })

  it("a cart without a usable record sends null, never a guessed version", async () => {
    for (const metadata of [null, {}, { aszf_elfogadas: {} }, { aszf_elfogadas: { verzio: "  " } }, { aszf_elfogadas: { verzio: 7 } }]) {
      const result = await prepareOrderPlacedMail("order_1", deps(metadata as never).deps)
      const facts = (result as { mail: { render: { facts: { legal_version: unknown } } } }).mail.render.facts
      expect([JSON.stringify(metadata), facts.legal_version]).toEqual([JSON.stringify(metadata), null])
    }
    expect(legalVersionOf(undefined)).toBeNull()
  })

  it("no address, or a missing order: nothing is sent", async () => {
    const noMail = { ...deps(null).deps, loadOrder: async () => order("order_1", 36, { email: " " }) }
    expect(await prepareOrderPlacedMail("order_1", noMail)).toEqual({ action: "skip", reason: "no_email" })
    const missing = { ...deps(null).deps, loadOrder: async () => null }
    expect(await prepareOrderPlacedMail("order_1", missing)).toEqual({ action: "skip", reason: "order_missing" })
  })
})

describe("when the refund notice goes", () => {
  const payment = (over: Partial<LoadedPayment> = {}): LoadedPayment => ({
    id: "pay_1",
    provider_id: "pp_stripe_stripe",
    refunds: [
      { id: "ref_old", amount: 2000, created_at: "2026-10-05T10:00:00Z" },
      { id: "ref_new", amount: 8000, created_at: "2026-10-05T11:00:00Z" },
    ],
    session_data: { payment_method: { card: { last4: "4242" } } },
    payment_data: { payment_method: "pm_1" },
    order: { id: "order_36", display_id: 36, email: "vevo@example.test" },
    ...over,
  })
  const prepare = (p: LoadedPayment | null) => prepareRefundMail("pay_1", { loadPayment: async () => p })

  it("the newest refund, keyed by it, with the running total and the session's card", async () => {
    const result = await prepare(payment())
    expect(result).toMatchObject({ action: "send", mail: { idempotency_key: "payment-refunded:ref_new" } })
    const text = (result as { mail: { content: { text: string } } }).mail.content.text
    expect(text).toContain(`Visszatérítettünk ${ft("8 000")} összeget a 4242 végű kártyádra`)
    expect(text).toContain(`Ebből a rendelésből eddig visszatérített összeg: ${ft("10 000")}`)
  })

  // MI PIROSÍT: ha a bekötés a fizetés adatát olvasná a munkamenet előtt
  it("reads the session's card before the payment's", async () => {
    const result = await prepare(payment({ payment_data: { payment_method: { card: { last4: "9999" } } } }))
    const text = (result as { mail: { content: { text: string } } }).mail.content.text
    expect(text).toContain("4242 végű")
    expect(text).not.toContain("9999")
  })

  it("not a card payment, no order, no address, no refund: nothing is sent", async () => {
    expect((await prepare(payment({ provider_id: "pp_acropora_cod" }))).action).toBe("skip")
    expect((await prepare(payment({ order: null }))).action).toBe("skip")
    expect((await prepare(payment({ order: { id: "o", display_id: 1, email: null } }))).action).toBe("skip")
    expect((await prepare(payment({ refunds: [] }))).action).toBe("skip")
    expect((await prepare(null)).action).toBe("skip")
  })
})

describe("sending", () => {
  it("off unless switched on with keys", () => {
    expect(operationsOrSkip({})).toBe(false)
    expect(operationsOrSkip({ ACROPORA_WEBSHOP_MAIL: "on" })).toBe(false)
    expect(
      operationsOrSkip({
        ACROPORA_WEBSHOP_MAIL: "on",
        GMAIL_WEBSHOP_CLIENT_ID: "a",
        GMAIL_WEBSHOP_CLIENT_SECRET: "b",
        GMAIL_WEBSHOP_REFRESH_TOKEN: "c",
      })
    ).toBe(true)
  })

  it("goes to the email channel with the idempotency key and the written content", async () => {
    const createNotifications = jest.fn(async () => ({}))
    const content = { subject: "S", text: "T", html: "<p>T</p>" }
    // the production shop: the mail goes to the notification module (a test shop collects it, mail-redirect.unit.spec.ts)
    const container = { resolve: (key: string) => (key === "notification" ? { createNotifications } : undefined) }
    await sendShopMail(
      container,
      { to: "vevo@example.test", template: "order-placed", idempotency_key: "order-placed:order_1", resource_id: "order_1", content },
      { ACROPORA_SHOP_ENV: "production" }
    )
    expect(createNotifications).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "vevo@example.test",
        channel: "email",
        idempotency_key: "order-placed:order_1",
        content,
      })
    )
  })
})
