import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const settleAddress = jest.fn()
const confirmAddress = jest.fn()
jest.mock("../../../../../../workflows/utils/customer-address/settle-address", () => ({
  settleAddress: (...a: unknown[]) => settleAddress(...a),
  confirmAddress: (...a: unknown[]) => confirmAddress(...a),
}))
const requestAddressConfirmation = jest.fn()
jest.mock("../../../../../../workflows/utils/customer-address/request-confirmation", () => ({
  requestAddressConfirmation: (...a: unknown[]) => requestAddressConfirmation(...a),
}))

import { signAddressToken } from "../../../../../../workflows/utils/customer-address/address-token"
import middlewares from "../../../../../middlewares"
import { POST as confirm } from "../confirm/route"
import { POST as resend } from "../resend/route"
import { GET } from "../route"
import { StorePostAddressConfirm } from "../validators"

/*
  WHAT TURNS THIS RED: the link confirming an account that is not the signed-in one, or an address the account no longer has; a bad link telling which
  half was wrong; a failed confirmation answered as one; an account shown as waiting when only a later step is unfinished; the resend's outcome behind
  a wrong status; the customer taken from anywhere but the session; the confirm route open without its validation.
*/
const SECRET = "s".repeat(40)
let email: string | null = "Vevo@Example.hu"
const scope = {
  resolve: (key: string) => {
    if (key === Modules.CUSTOMER) return { retrieveCustomer: async (id: string) => ({ id, email }) }
    if (key === ContainerRegistrationKeys.CONFIG_MODULE) return { projectConfig: { http: { jwtSecret: SECRET } } }
    throw new Error(key)
  },
}
const call = async (handler: (req: never, res: never) => Promise<unknown>, token?: string, customer: string | undefined = "cus_1") => {
  const res = {
    code: 200,
    body: undefined as unknown,
    status(code: number) {
      this.code = code
      return this
    },
    json(body: unknown) {
      this.body = body
    },
  }
  const auth_context = customer === "" ? undefined : { actor_id: customer }
  await handler({ auth_context, validatedBody: { token }, body: { customer_id: "cus_2" }, scope } as never, res as never)
  return [res.code, res.body]
}
beforeEach(() => {
  jest.resetAllMocks()
  email = "Vevo@Example.hu"
  confirmAddress.mockResolvedValue("settled")
})

describe("the link, opened signed in", () => {
  const link = (over: Partial<{ customerId: string; email: string }> = {}, secret = SECRET) =>
    signAddressToken({ customerId: "cus_1", email: "vevo@example.hu", ...over }, secret)

  it("confirms the signed-in customer's address, and takes nothing from the profile (the password is known)", async () => {
    expect(await call(confirm, link())).toEqual([200, { status: "confirmed" }])
    expect(confirmAddress).toHaveBeenCalledWith(scope, "cus_1", { takesOver: false })
  })

  it.each([
    ["another customer's link", () => link({ customerId: "cus_2" })],
    ["a link for an address the account no longer has", () => link({ email: "regi@example.hu" })],
    ["another secret's", () => link({}, "x".repeat(40))],
    ["no token at all", () => "x".repeat(20)],
  ])("%s: the same refusal, nothing written", async (_name, token) => {
    await expect(call(confirm, token())).rejects.toMatchObject({ type: "invalid_data", message: "The link is not valid or has expired." })
    expect(confirmAddress).not.toHaveBeenCalled()
  })

  it("an account without an address is confirmed by no link, not even one for an empty address", async () => {
    email = null
    await expect(call(confirm, link({ email: "" }))).rejects.toMatchObject({ type: "invalid_data" })
    expect(confirmAddress).not.toHaveBeenCalled()
  })

  it("a row that is no account is not answered as confirmed", async () => {
    confirmAddress.mockResolvedValue("waiting")
    await expect(call(confirm, link())).rejects.toMatchObject({ type: "invalid_data" })
  })

  it("a confirmation that could not be written is an error, not an answer", async () => {
    confirmAddress.mockRejectedValue(new Error("db down"))
    await expect(call(confirm, link())).rejects.toThrow("db down")
  })

  it("the body is checked, and a session is needed", async () => {
    const route = middlewares.routes?.find((r) => r.matcher === "/store/customers/me/address-confirmation/confirm")
    expect((route as { methods?: unknown }).methods).toEqual(["POST"])
    expect(route?.middlewares).toHaveLength(1)
    expect(StorePostAddressConfirm.safeParse({ token: link() }).success).toBe(true)
    for (const bad of [{}, { token: "x" }, { token: "x".repeat(2001) }, { token: link(), customer_id: "cus_2" }])
      expect(StorePostAddressConfirm.safeParse(bad).success).toBe(false)
    await expect(call(confirm, link(), "")).rejects.toMatchObject({ type: "unauthorized" })
    await expect(call(resend, undefined, "")).rejects.toMatchObject({ type: "unauthorized" })
    expect((await call(GET, undefined, ""))[0]).toBe(401)
  })
})

describe("the state", () => {
  it.each([
    ["waiting", "waiting"],
    ["settled", "confirmed"],
    ["already", "confirmed"],
    ["unfinished", "confirmed"],
  ])("%s: %s", async (settled, status) => {
    settleAddress.mockResolvedValue(settled)
    expect(await call(GET)).toEqual([200, { status }])
    expect(settleAddress).toHaveBeenCalledWith(scope, "cus_1")
  })
})

describe("a new mail", () => {
  it.each([
    ["sent", 200],
    ["confirmed", 200],
    ["too_many", 429],
    ["unavailable", 503],
  ])("%s: %i, for the session's customer", async (status, code) => {
    requestAddressConfirmation.mockResolvedValue(status)
    expect(await call(resend)).toEqual([code, { status }])
    expect(requestAddressConfirmation).toHaveBeenCalledWith(scope, "cus_1")
  })
})
