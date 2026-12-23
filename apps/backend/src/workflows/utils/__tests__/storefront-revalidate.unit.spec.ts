import {
  InventoryEvents,
  ProductVariantWorkflowEvents,
  ProductWorkflowEvents,
} from "@medusajs/framework/utils"

import inventoryChangedRevalidate, {
  config as inventoryConfig,
} from "../../../subscribers/inventory-changed-revalidate"
import priceChangedRevalidate, { config } from "../../../subscribers/price-changed-revalidate"
import productChangedRevalidate, {
  config as productConfig,
} from "../../../subscribers/product-changed-revalidate"
import {
  INVENTORY_CHANGE_EVENTS,
  PRICE_CHANGE_EVENTS,
  PRODUCT_CHANGE_EVENTS,
  resetRevalidateBurst,
  REVALIDATE_MAX_WAIT_MS,
  REVALIDATE_QUIET_MS,
  REVALIDATE_RETRY_MS,
  revalidateBurst,
  revalidateCoalescer,
  sendStorefrontRevalidate,
  storefrontRevalidateConfig,
} from "../storefront-revalidate"

/*
  THE STOREFRONT CACHE ON A PRICE CHANGE (card 2d22116c). WHAT TURNS THIS RED:
  - the subscriber listens to anything but the pricing module's price events;
  - it calls without the secret, with another tag, or without both settings;
  - a projection run of hundreds of price writes makes hundreds of calls;
  - a failed call throws (a price write would fail on a cache).
*/
const logger = () => ({ info: jest.fn(), warn: jest.fn() })

describe("the storefront revalidate settings", () => {
  it("needs both the address and the secret, and builds the route", () => {
    expect(
      storefrontRevalidateConfig({
        ACROPORA_STOREFRONT_URL: "https://commerce-stage.example.test/",
        STOREFRONT_REVALIDATE_SECRET: " titok ",
      } as never)
    ).toEqual({ url: "https://commerce-stage.example.test/api/revalidate", secret: "titok" })
    expect(storefrontRevalidateConfig({ ACROPORA_STOREFRONT_URL: "https://x.test" } as never)).toBeNull()
    expect(storefrontRevalidateConfig({ STOREFRONT_REVALIDATE_SECRET: "t" } as never)).toBeNull()
  })

  it("calls STOREFRONT_REVALIDATE_URL when it is set, else the public address (the test shop's is behind Basic authentication)", () => {
    const secret = "titok"
    expect(
      storefrontRevalidateConfig({
        ACROPORA_STOREFRONT_URL: "https://shop.example.test",
        STOREFRONT_REVALIDATE_URL: " http://storefront-internal:8000/ ",
        STOREFRONT_REVALIDATE_SECRET: secret,
      } as never)
    ).toEqual({ url: "http://storefront-internal:8000/api/revalidate", secret })
    // blank means "not set": the public address is used
    expect(
      storefrontRevalidateConfig({
        ACROPORA_STOREFRONT_URL: "https://shop.example.test",
        STOREFRONT_REVALIDATE_URL: "   ",
        STOREFRONT_REVALIDATE_SECRET: secret,
      } as never)
    ).toEqual({ url: "https://shop.example.test/api/revalidate", secret })
    // the internal address alone is enough, and the secret is still needed
    expect(
      storefrontRevalidateConfig({ STOREFRONT_REVALIDATE_URL: "http://storefront-internal:8000", STOREFRONT_REVALIDATE_SECRET: secret } as never)
    ).toEqual({ url: "http://storefront-internal:8000/api/revalidate", secret })
    expect(storefrontRevalidateConfig({ STOREFRONT_REVALIDATE_URL: "http://storefront-internal:8000" } as never)).toBeNull()
  })
})

describe("sending the revalidate", () => {
  const cfg = { url: "https://x.test/api/revalidate", secret: "titok" }

  it("posts the products tag with the secret", async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, status: 200 }))
    expect(await sendStorefrontRevalidate(cfg, logger(), fetchImpl as never)).toBe(true)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(cfg.url)
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>)["x-revalidate-secret"]).toBe("titok")
    expect(JSON.parse(String(init.body))).toEqual({ tags: ["products"] })
  })

  it("posts the given tags (the redirect list, SEO P0 PR 7a)", async () => {
    const fetchImpl = jest.fn(async () => ({ ok: true, status: 200 }))
    expect(
      await sendStorefrontRevalidate(cfg, logger(), fetchImpl as never, ["redirects"])
    ).toBe(true)
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toEqual({ tags: ["redirects"] })
  })

  it("a refusal or a network error is logged, never thrown", async () => {
    const log = logger()
    expect(
      await sendStorefrontRevalidate(cfg, log, (async () => ({ ok: false, status: 401 })) as never)
    ).toBe(false)
    expect(
      await sendStorefrontRevalidate(cfg, log, (async () => {
        throw new Error("ECONNREFUSED")
      }) as never)
    ).toBe(false)
    expect(log.warn).toHaveBeenCalledTimes(2)
  })
})

describe("one call per window (the brands)", () => {
  it("many events in a window make one call, and the next window another", () => {
    const timers: (() => void)[] = []
    const send = jest.fn(async () => true)
    const coalescer = revalidateCoalescer(send, 3000, (run) => timers.push(run))
    for (let i = 0; i < 300; i++) coalescer.request()
    expect(timers).toHaveLength(1)
    timers[0]!()
    expect(send).toHaveBeenCalledTimes(1)
    coalescer.request()
    expect(timers).toHaveLength(2)
  })
})

/*
  ONE EMPTYING PER BURST (card bcc3abed). WHAT TURNS THIS RED: a call for every few seconds of a projection run; the three kinds of
  event each with a call of their own; the last change of a burst left without a call (an old price until the next change); a burst
  that never goes quiet holding a sold-out product "in stock" beyond the limit; a failed call of a short burst never made again, or
  made again and again.
*/
describe("one call per burst", () => {
  const settings = { quietMs: 10_000, maxWaitMs: 30_000, retryMs: 30_000 }
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it("goes out when the burst has ended, once, whatever the changes were", () => {
    const send = jest.fn(async () => true)
    const burst = revalidateBurst(send, settings)
    for (const source of ["price-changed", "inventory-changed", "price-changed"]) {
      burst.request(source)
      jest.advanceTimersByTime(4_000)
    }
    // 12 s after the first change, 4 s after the last
    expect(send).not.toHaveBeenCalled()
    jest.advanceTimersByTime(5_999)
    expect(send).not.toHaveBeenCalled()
    jest.advanceTimersByTime(1)
    expect(send.mock.calls).toEqual([[["inventory-changed", "price-changed"]]])
    jest.advanceTimersByTime(600_000)
    expect(send).toHaveBeenCalledTimes(1)
    // the next burst names its own source only
    burst.request("product-changed")
    jest.advanceTimersByTime(10_000)
    expect(send.mock.calls.slice(1)).toEqual([[["product-changed"]]])
  })

  it("a run of five minutes: a call every thirty seconds, and one after its last change", () => {
    const at: number[] = []
    const burst = revalidateBurst(async () => at.push(Date.now()) > 0, settings)
    const start = Date.now()
    let last = 0
    for (let i = 0; i < 300; i++) {
      burst.request("price-changed")
      last = Date.now()
      jest.advanceTimersByTime(1_000)
    }
    jest.advanceTimersByTime(60_000)
    expect(at[0]! - start).toBe(30_000)
    expect(at.length).toBeLessThanOrEqual(11)
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeLessThanOrEqual(31_000)
    // the last change is never left without a call
    expect(at.at(-1)!).toBeGreaterThan(last)
    expect(at.at(-1)!).toBeLessThanOrEqual(last + 10_000)
  })

  it("a failed call is made once more, thirty seconds later, and only once", async () => {
    const send = jest.fn(async (_sources: string[]) => false)
    const burst = revalidateBurst(send, settings)
    burst.request("price-changed")
    await jest.advanceTimersByTimeAsync(10_000 + 29_999)
    expect(send).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(send.mock.calls).toEqual([[["price-changed"]], [["price-changed"]]])
    await jest.advanceTimersByTimeAsync(600_000)
    expect(send).toHaveBeenCalledTimes(2)
    // the next burst has its own second try
    burst.request("inventory-changed")
    await jest.advanceTimersByTimeAsync(600_000)
    expect(send.mock.calls.slice(2)).toEqual([[["inventory-changed"]], [["inventory-changed"]]])
  })

  it("a call that throws is a failed one too", async () => {
    const send = jest.fn(async (_sources: string[]) => true).mockRejectedValueOnce(new Error("x"))
    revalidateBurst(send, settings).request("price-changed")
    await jest.advanceTimersByTimeAsync(600_000)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it("a change before the second try carries it along: one call, naming both, after the change's own quiet time", async () => {
    const send = jest.fn(async (_sources: string[]) => true).mockResolvedValueOnce(false)
    const burst = revalidateBurst(send, settings)
    burst.request("price-changed")
    await jest.advanceTimersByTimeAsync(10_000 + 5_000)
    burst.request("product-changed")
    await jest.advanceTimersByTimeAsync(9_999)
    expect(send).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(send.mock.calls.slice(1)).toEqual([[["price-changed", "product-changed"]]])
    await jest.advanceTimersByTimeAsync(600_000)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it("changes cannot put the second try off", async () => {
    const send = jest.fn(async (_sources: string[]) => true).mockResolvedValueOnce(false)
    const burst = revalidateBurst(send, settings)
    burst.request("price-changed")
    await jest.advanceTimersByTimeAsync(35_000)
    // the call failed at 10 s, so its second try is due at 40 s at the latest, and not earlier
    burst.request("price-changed")
    await jest.advanceTimersByTimeAsync(4_999)
    expect(send).toHaveBeenCalledTimes(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it("a change that arrives while the failing call is out needs no second try of its own", async () => {
    let answer = (_ok: boolean) => {}
    const send = jest
      .fn(async (_sources: string[]) => true)
      .mockImplementationOnce(() => new Promise<boolean>((resolve) => (answer = resolve)))
    const burst = revalidateBurst(send, settings)
    burst.request("price-changed")
    await jest.advanceTimersByTimeAsync(10_000)
    burst.request("inventory-changed")
    answer(false)
    await jest.advanceTimersByTimeAsync(600_000)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it("the three subscribers share one call, and the limits are the agreed ones", async () => {
    expect([REVALIDATE_QUIET_MS, REVALIDATE_MAX_WAIT_MS, REVALIDATE_RETRY_MS]).toEqual([10_000, 30_000, 30_000])
    const saved = { ...process.env }
    const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200 } as never)
    process.env.ACROPORA_STOREFRONT_URL = "https://shop.example.test"
    process.env.STOREFRONT_REVALIDATE_SECRET = "titok"
    resetRevalidateBurst()
    try {
      const args = { container: { resolve: () => logger() }, event: { data: { id: "x" } } } as never
      await productChangedRevalidate(args)
      await jest.advanceTimersByTimeAsync(5_000)
      await priceChangedRevalidate(args)
      await inventoryChangedRevalidate(args)
      await jest.advanceTimersByTimeAsync(REVALIDATE_QUIET_MS)
      expect(fetchSpy).toHaveBeenCalledTimes(1)
      expect(JSON.parse(String(fetchSpy.mock.calls[0]![1]!.body))).toEqual({ tags: ["products"] })
    } finally {
      process.env = saved
      fetchSpy.mockRestore()
      resetRevalidateBurst()
    }
  })
})

describe("the subscriber", () => {
  it("listens to the pricing module's price and price list events, and does nothing without the settings", async () => {
    expect(config.event).toEqual([...PRICE_CHANGE_EVENTS])
    expect(PRICE_CHANGE_EVENTS).toEqual([
      "pricing.price.created",
      "pricing.price.updated",
      "pricing.price.deleted",
      "pricing.price-list.created",
      "pricing.price-list.updated",
      "pricing.price-list.deleted",
    ])
    const resolve = jest.fn()
    const saved = { ...process.env }
    delete process.env.ACROPORA_STOREFRONT_URL
    delete process.env.STOREFRONT_REVALIDATE_SECRET
    try {
      await priceChangedRevalidate({ container: { resolve }, event: { data: { id: "p" } } } as never)
      expect(resolve).not.toHaveBeenCalled()
    } finally {
      process.env = saved
    }
  })
})

/*
  THE STOREFRONT CACHE ON A STOCK CHANGE (FE-7 part 3). WHAT TURNS THIS RED:
  the subscriber listens to anything but the inventory module's level events
  (a reservation or a stock projection would leave a cached page "in stock"),
  the names drift from Medusa's own builder, or it calls without the settings.
*/
describe("the inventory subscriber", () => {
  it("listens to the inventory module's level events, named as Medusa builds them", async () => {
    expect(inventoryConfig.event).toEqual([...INVENTORY_CHANGE_EVENTS])
    expect(INVENTORY_CHANGE_EVENTS).toEqual([
      InventoryEvents.INVENTORY_LEVEL_CREATED,
      InventoryEvents.INVENTORY_LEVEL_UPDATED,
      InventoryEvents.INVENTORY_LEVEL_DELETED,
    ])
  })

  it("does nothing without the settings", async () => {
    const resolve = jest.fn()
    const saved = { ...process.env }
    delete process.env.ACROPORA_STOREFRONT_URL
    delete process.env.STOREFRONT_REVALIDATE_SECRET
    try {
      await inventoryChangedRevalidate({ container: { resolve }, event: { data: { id: "il" } } } as never)
      expect(resolve).not.toHaveBeenCalled()
    } finally {
      process.env = saved
    }
  })
})

/*
  THE STOREFRONT CACHE ON A PRODUCT CHANGE (SEO P0 PR 7d stage measurement).
  WHAT TURNS THIS RED: the subscriber listens to anything but the product and
  variant workflows' events (a new handle or title would stay behind a cached
  empty lookup), the names drift from Medusa's own, or it calls without the
  settings.
*/
describe("the product subscriber", () => {
  it("listens to the product and variant workflows' events, named as Medusa builds them", () => {
    expect(productConfig.event).toEqual([...PRODUCT_CHANGE_EVENTS])
    expect(PRODUCT_CHANGE_EVENTS).toEqual([
      ProductWorkflowEvents.CREATED,
      ProductWorkflowEvents.UPDATED,
      ProductWorkflowEvents.DELETED,
      ProductVariantWorkflowEvents.CREATED,
      ProductVariantWorkflowEvents.UPDATED,
      ProductVariantWorkflowEvents.DELETED,
    ])
  })

  it("does nothing without the settings", async () => {
    const resolve = jest.fn()
    const saved = { ...process.env }
    delete process.env.ACROPORA_STOREFRONT_URL
    delete process.env.STOREFRONT_REVALIDATE_SECRET
    try {
      await productChangedRevalidate({ container: { resolve }, event: { data: { id: "p" } } } as never)
      expect(resolve).not.toHaveBeenCalled()
    } finally {
      process.env = saved
    }
  })
})
