import { openingShopReadout, openingWriteRefusal } from "../unas-opening-write-guard"

/*
  WHAT TURNS THIS RED (task commerce-k7-eles-kapcsolo): a write on a live key without the live confirmation (the guard as it was); the live
  confirmation accepted on the test shop, or on a backend that proves to be the live shop by only one or two of the three settings, or that is
  another shop; the live shop refused when everything names it; the readout printing a key.
*/
const HOST = "shop.example.test"
const env = (over: Record<string, string | undefined> = {}) => over as NodeJS.ProcessEnv
const TEST_SHOP = { STRIPE_API_KEY: "sk_test_abc123", ACROPORA_STOREFRONT_URL: "https://next.example.test" }
const LIVE_SHOP = { STRIPE_API_KEY: "sk_live_abc123", ACROPORA_SHOP_ENV: "production", ACROPORA_STOREFRONT_URL: `https://${HOST}/` }

describe("openingWriteRefusal without the live confirmation", () => {
  it("lets the test shop write, whatever else is not set there", () => {
    expect(openingWriteRefusal(undefined, env(TEST_SHOP))).toBeNull()
    expect(openingWriteRefusal(undefined, env({ STRIPE_API_KEY: "sk_test_abc123" }))).toBeNull()
  })

  it.each([
    ["the live shop", LIVE_SHOP],
    ["a live key alone", { STRIPE_API_KEY: "sk_live_abc123" }],
    ["a restricted live key", { STRIPE_API_KEY: "rk_live_abc123" }],
    ["no key", {}],
    ["an empty key", { STRIPE_API_KEY: " " }],
  ])("refuses %s, in the words it always did", (_name, shop) => {
    expect(openingWriteRefusal(undefined, env(shop))).toBe("refused: STRIPE_API_KEY is not a Stripe TEST key, so this is not provably the test shop")
  })

  it("refuses a shop marked production that still has a TEST key: the live shop must not pass for the test shop", () => {
    expect(openingWriteRefusal(undefined, env({ ...LIVE_SHOP, STRIPE_API_KEY: "sk_test_abc123" }))).toMatch(/ACROPORA_SHOP_ENV is production/)
  })
})

describe("openingWriteRefusal with the live confirmation", () => {
  it("lets the named live shop write, on a secret or a restricted live key", () => {
    expect(openingWriteRefusal(HOST, env(LIVE_SHOP))).toBeNull()
    expect(openingWriteRefusal(HOST, env({ ...LIVE_SHOP, STRIPE_API_KEY: "rk_live_abc123" }))).toBeNull()
    expect(openingWriteRefusal(HOST, env({ ...LIVE_SHOP, ACROPORA_STOREFRONT_URL: "https://SHOP.example.test" }))).toBeNull()
  })

  // each row differs from the live shop in ONE setting, so each condition is measured alone
  it.each([
    ["a test key", { STRIPE_API_KEY: "sk_test_abc123" }, /not a Stripe LIVE key/],
    ["no key", { STRIPE_API_KEY: undefined }, /not a Stripe LIVE key/],
    ["a publishable live key", { STRIPE_API_KEY: "pk_live_abc123" }, /not a Stripe LIVE key/],
    ["no production mark", { ACROPORA_SHOP_ENV: undefined }, /ACROPORA_SHOP_ENV is not production/],
    ["another mark", { ACROPORA_SHOP_ENV: "staging" }, /ACROPORA_SHOP_ENV is not production/],
    ["no storefront address", { ACROPORA_STOREFRONT_URL: undefined }, /is not an https address/],
    ["a plain http address", { ACROPORA_STOREFRONT_URL: `http://${HOST}` }, /is not an https address/],
    ["another shop's address", { ACROPORA_STOREFRONT_URL: "https://next.example.test" }, /does not name this shop/],
    ["an address that only starts with the name", { ACROPORA_STOREFRONT_URL: `https://${HOST}.other.test` }, /does not name this shop/],
  ])("refuses the live shop with %s", (_name, change, message) => {
    expect(openingWriteRefusal(HOST, env({ ...LIVE_SHOP, ...change }))).toMatch(message)
  })

  it("refuses the test shop, even when its own host is named", () => {
    expect(openingWriteRefusal("next.example.test", env(TEST_SHOP))).toMatch(/not a Stripe LIVE key/)
  })
})

describe("openingShopReadout", () => {
  it("says what the backend is, never the key", () => {
    expect(openingShopReadout(env(LIVE_SHOP))).toEqual({ stripe_key: "live", production: true, storefront_host: HOST })
    expect(openingShopReadout(env(TEST_SHOP))).toEqual({ stripe_key: "test", production: false, storefront_host: "next.example.test" })
    expect(openingShopReadout(env({ STRIPE_API_KEY: "whatever" }))).toEqual({ stripe_key: "other", production: false, storefront_host: null })
    expect(JSON.stringify(openingShopReadout(env(LIVE_SHOP)))).not.toContain("abc123")
  })
})
