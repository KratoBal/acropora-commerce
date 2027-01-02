import middlewares from "../../../middlewares"
import { staffCartLinkOpenAttempts, staffCartLinkViewAttempts, staffLinkKeyOf } from "../../../attempt-limits"
import { sealStaffLink } from "../../../../workflows/utils/staff-cart/token"
import { StoreOpenStaffCartLink } from "../validators"

const SECRET = "made-up-secret-for-the-staff-link-tests-0000" // scan-secrets: allow - a made-up test value
const env = {
  ACROPORA_PAYMENT_LINK_SECRET: SECRET,
  ACROPORA_STOREFRONT_URL: "https://shop.example.com",
} as unknown as NodeJS.ProcessEnv

const request = (token: unknown) => ({ body: { token } }) as never

describe("the store's door of the telephone-order link", () => {
  it("counts by the cart of a token this server sealed, and by nothing otherwise", () => {
    const token = sealStaffLink({ cart_id: "cart_kitalalt_01", expires_at: 1 }, SECRET)
    expect(staffLinkKeyOf(request(token), env)).toBe("cart_kitalalt_01")
    expect(staffLinkKeyOf(request("forged"), env)).toBeNull()
    expect(staffLinkKeyOf(request(undefined), env)).toBeNull()
    expect(staffLinkKeyOf(request(token), {} as NodeJS.ProcessEnv)).toBeNull()
  })

  it.each([
    ["/store/staff-cart-link", staffCartLinkViewAttempts],
    ["/store/staff-cart-link/open", staffCartLinkOpenAttempts],
  ])("%s is limited before its body is validated", (matcher, limit) => {
    const route = (middlewares.routes ?? []).find((entry) => entry.matcher === matcher)
    expect(route?.middlewares?.[0]).toBe(limit)
    expect(route?.middlewares).toHaveLength(2)
    // a method keeps the matcher exact: without one the view's strict body check would run on `open` too
    const entry = route as { method?: unknown; methods?: unknown }
    expect(entry.methods ?? entry.method).toBeDefined()
  })

  it("takes the postcode or the phone, one of the two", () => {
    expect(StoreOpenStaffCartLink.safeParse({ token: "t", postal_code: "1111" }).success).toBe(true)
    expect(StoreOpenStaffCartLink.safeParse({ token: "t", phone: "06 30 111 2222" }).success).toBe(true)
    expect(StoreOpenStaffCartLink.safeParse({ token: "t", postal_code: "1111", phone: "1" }).success).toBe(false)
    expect(StoreOpenStaffCartLink.safeParse({ token: "t" }).success).toBe(false)
  })
})
