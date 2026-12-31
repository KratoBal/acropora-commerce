import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const deletion = { calls: [] as string[] }
jest.mock("../../../../../../workflows/utils/account-deletion/delete-account", () => ({
  deleteCustomerAccount: async (customerId: string) => {
    deletion.calls.push(customerId)
    return {
      email: "a@example.hu",
      first_name: "Anna",
      last_name: "Teszt",
      language: null,
      loyaltyForfeited: 0,
      newsletterLeft: false,
      authIdentitiesDeleted: 1,
      authIdentitiesUnlinked: 0,
      mailsScrubbed: 0,
      os: "skipped",
    }
  },
}))
jest.mock("../../../../../../workflows/utils/account-deletion/deps", () => ({ accountDeletionDeps: () => ({}) }))
const mails = { calls: [] as unknown[] }
jest.mock("../../../../../../workflows/utils/webshop-mail/account-mails", () => ({
  notifyCustomerDeleted: async (_scope: unknown, input: unknown) => {
    mails.calls.push(input)
    return { sent: true }
  },
}))

import middlewares from "../../../../../middlewares"
import { POST, confirmationAccepted } from "../route"
import { StoreDeleteAccount } from "../validators"

/**
 * THE CUSTOMER DELETES ONLY THEIR OWN ACCOUNT, ONLY WITH THE WORD, AND WITH THE PASSWORD WHEN THERE IS ONE. What must fail: a deletion without
 * the confirmation word; a password account deleted without its password, or with a wrong one, or with a password that checks out for ANOTHER
 * identity; the customer taken from anywhere but the session; a Google account (no password) refused; the route missing its body validation;
 * a mail to an address nobody has confirmed (task megerositett-cim), or the address judged after the deletion emptied it.
 */
type Identity = { authId: string; email: string; password: string }
const PASSWORD_IDENTITIES: Identity[] = [{ authId: "authid_pw", email: "a@example.hu", password: "titok-a" }]

function request(
  authIdentityId: string | undefined,
  body: { confirmation: string; password?: string },
  options: { checkReturnsId?: string; metadata?: Record<string, unknown> | null } = {}
) {
  const metadata = options.metadata === undefined ? { acropora_verified_email: "a@example.hu" } : options.metadata
  const auth = {
    listProviderIdentities: async (filter: { auth_identity_id?: string; provider?: string }) =>
      PASSWORD_IDENTITIES.filter((i) => i.authId === filter.auth_identity_id && filter.provider === "emailpass").map((i) => ({
        entity_id: i.email,
        auth_identity_id: i.authId,
      })),
    authenticate: async (_provider: string, data: { body: { email: string; password: string } }) => {
      const found = PASSWORD_IDENTITIES.find((i) => i.email === data.body.email && i.password === data.body.password)
      return found ? { success: true, authIdentity: { id: options.checkReturnsId ?? found.authId } } : { success: false }
    },
  }
  const req = {
    auth_context: authIdentityId ? { actor_id: "cus_session", auth_identity_id: authIdentityId } : undefined,
    validatedBody: body,
    scope: {
      resolve: (key: string) => {
        if (key === Modules.AUTH) return auth
        // as it stands before the deletion: afterwards the row has no address to judge
        if (key === Modules.CUSTOMER)
          return { retrieveCustomer: async (id: string) => ({ id, email: deletion.calls.length ? null : "a@example.hu", metadata }) }
        if (key === ContainerRegistrationKeys.LOGGER) return { info: () => undefined, warn: () => undefined }
        throw new Error(`unexpected resolve ${key}`)
      },
    },
  }
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(b: unknown) {
      this.body = b
    },
  }
  return { req, res }
}

beforeEach(() => {
  deletion.calls = []
  mails.calls = []
})

describe("POST /store/customers/me/delete", () => {
  it("a password account: the word and the right password delete the SESSION's customer", async () => {
    const { req, res } = request("authid_pw", { confirmation: " törlés ", password: "titok-a" })
    await POST(req as never, res as never)
    expect(res.body).toEqual({ deleted: true })
    expect(deletion.calls).toEqual(["cus_session"])
    // the deletion's mail goes to the address read BEFORE the deletion (Balázs's UNAS text 4)
    expect(mails.calls).toEqual([{ customer_id: "cus_session", email: "a@example.hu", name: expect.any(Function), language: null }])
    // the parts are put in the order of the notice's language by the sender
    const { name } = mails.calls[0] as { name: (locale: "hu" | "en") => string | null }
    expect([name("hu"), name("en")]).toEqual(["Teszt Anna", "Anna Teszt"])
  })

  it("an account whose address nobody has confirmed is deleted too, without a mail to that address; an imported one with it", async () => {
    const unknown = request("authid_google", { confirmation: "TÖRLÉS" }, { metadata: null })
    await POST(unknown.req as never, unknown.res as never)
    expect(unknown.res.body).toEqual({ deleted: true })
    expect(deletion.calls).toEqual(["cus_session"])
    expect(mails.calls).toEqual([])
    deletion.calls = []
    const old = request("authid_google", { confirmation: "TÖRLÉS" }, { metadata: { unas_identity: "imported" } })
    await POST(old.req as never, old.res as never)
    expect(mails.calls).toHaveLength(1)
  })

  it.each([
    ["no password", { confirmation: "TÖRLÉS" }, "Current password is required"],
    ["a wrong password", { confirmation: "TÖRLÉS", password: "rossz" }, "Current password is incorrect"],
    ["a wrong word", { confirmation: "torol", password: "titok-a" }, "Confirmation word is incorrect"],
  ])("refuses %s and deletes nothing", async (_label, body, message) => {
    const { req, res } = request("authid_pw", body)
    await expect(POST(req as never, res as never)).rejects.toThrow(message)
    expect(deletion.calls).toEqual([])
    expect(mails.calls).toEqual([])
  })

  it("a password that checks out for another identity deletes nothing", async () => {
    const { req, res } = request("authid_pw", { confirmation: "TÖRLÉS", password: "titok-a" }, { checkReturnsId: "authid_other" })
    await expect(POST(req as never, res as never)).rejects.toThrow("Current password is incorrect")
    expect(deletion.calls).toEqual([])
  })

  it("a Google account (no password sign-in): the word is enough", async () => {
    const { req, res } = request("authid_google", { confirmation: "DELETE" })
    await POST(req as never, res as never)
    expect(deletion.calls).toEqual(["cus_session"])
  })

  it("without a session it is unauthorized", async () => {
    const { req, res } = request(undefined, { confirmation: "TÖRLÉS" })
    await expect(POST(req as never, res as never)).rejects.toThrow("Unauthorized")
    expect(deletion.calls).toEqual([])
  })

  it("the word is case- and space-insensitive, nothing else counts", () => {
    expect(confirmationAccepted("Törlés")).toBe(true)
    expect(confirmationAccepted("  delete ")).toBe(true)
    expect(confirmationAccepted("TORLES")).toBe(false)
    expect(confirmationAccepted("")).toBe(false)
  })

  it("the route validates its body (no extra field)", () => {
    // defineMiddlewares turns `method` into `methods`
    const route = middlewares.routes?.find(
      (r) => r.matcher === "/store/customers/me/delete" && (r as { methods?: string[] }).methods?.includes("POST")
    )
    expect(route?.middlewares).toHaveLength(1)
    expect(StoreDeleteAccount.safeParse({ confirmation: "TÖRLÉS", customer_id: "cus_other" }).success).toBe(false)
  })
})
