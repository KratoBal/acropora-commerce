import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../../../../modules/webshop-mail-outbox"
import authCredentialsUpdatedMail, { config } from "../../../../subscribers/auth-credentials-updated-mail"

const notifyPasswordChanged = jest.fn()
const loadAccountByEmail = jest.fn()
jest.mock("../account-mails", () => ({
  notifyPasswordChanged: (...args: unknown[]) => notifyPasswordChanged(...args),
  loadAccountByEmail: (...args: unknown[]) => loadAccountByEmail(...args),
}))
const confirmAddress = jest.fn()
jest.mock("../../customer-address/settle-address", () => ({ confirmAddress: (...args: unknown[]) => confirmAddress(...args) }))

/*
  WHAT TURNS THIS RED (card cdb171a9). A notice for an ADMIN user's reset or another provider's credentials (a customer's mailbox told about something it did not
  do); a notice with no address to send it to; the subscriber on a wrong event; a lookup that throws taking the event down or logging an address.
  AND (task megerositett-cim): a finished reset not confirming the account's address, or confirming it after the notice; another account's address
  confirmed by it (the identity's address and the account's are not one); a failed confirmation followed by the notice.
*/
const identity = (over: Record<string, unknown> = {}) => ({
  app_metadata: { customer_id: "cus_1" },
  provider_identities: [{ provider: "emailpass", entity_id: "marta@example.hu" }],
  ...over,
})
const auth = { retrieveAuthIdentity: jest.fn() }
const warnings: string[] = []
const outbox = { listWebshopMailOutboxes: jest.fn() }
const container = { resolve: (key: string) => (key === "auth" ? auth : key === WEBSHOP_MAIL_OUTBOX_MODULE ? outbox : { warn: (message: string) => warnings.push(message) }) } as never
const run = (data: Record<string, unknown>) => authCredentialsUpdatedMail({ event: { name: "auth.credentials_updated", data }, container } as never)

beforeEach(() => {
  notifyPasswordChanged.mockReset().mockResolvedValue({ sent: true })
  auth.retrieveAuthIdentity.mockReset().mockResolvedValue(identity())
  loadAccountByEmail.mockReset().mockResolvedValue({ id: "cus_1" })
  confirmAddress.mockReset().mockResolvedValue("settled")
  outbox.listWebshopMailOutboxes.mockReset().mockResolvedValue([{ facts: { locale: "en" } }])
  warnings.length = 0
})

describe("the finished password reset's notice", () => {
  it("listens to Medusa's own credentials event", () => {
    expect(config.event).toBe("auth.credentials_updated")
  })

  it("a customer's emailpass credentials: the notice goes to the identity's address", async () => {
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    expect(auth.retrieveAuthIdentity).toHaveBeenCalledWith("authid_1", { relations: ["provider_identities"] })
    expect(notifyPasswordChanged).toHaveBeenCalledTimes(1)
    expect(notifyPasswordChanged.mock.calls[0][1]).toMatchObject({ email: "marta@example.hu", changed_at: expect.any(Number) })
  })

  it("speaks the language the last reset was asked for in; without that row, or when it cannot be read, the account's own", async () => {
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    expect(outbox.listWebshopMailOutboxes).toHaveBeenCalledWith(
      { template: "password-reset", resource_id: "cus_1" },
      { order: { created_at: "DESC" }, take: 1 }
    )
    outbox.listWebshopMailOutboxes.mockResolvedValue([])
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    outbox.listWebshopMailOutboxes.mockRejectedValue(new Error("down"))
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    expect(notifyPasswordChanged.mock.calls.map((call) => call[1].language)).toEqual(["en", null, null])
  })

  it("the address is confirmed first, by its owner taking the account over; then the notice", async () => {
    const order: string[] = []
    confirmAddress.mockImplementation(async () => void order.push("confirm"))
    notifyPasswordChanged.mockImplementation(async () => void order.push("notice"))
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    expect(confirmAddress).toHaveBeenCalledWith(container, "cus_1", { takesOver: true })
    expect(order).toEqual(["confirm", "notice"])
  })

  it.each([
    ["the address is another account's", { id: "cus_other" }],
    ["no account has the address", null],
  ])("%s: nothing is confirmed", async (_name, found) => {
    loadAccountByEmail.mockResolvedValue(found)
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    expect(confirmAddress).not.toHaveBeenCalled()
  })

  it("a confirmation that fails is logged and sends no notice", async () => {
    confirmAddress.mockRejectedValue(new Error("marta@example.hu"))
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    expect(notifyPasswordChanged).not.toHaveBeenCalled()
    expect(warnings).toEqual([expect.stringContaining("the address was not confirmed")])
    expect(warnings[0]).not.toContain("marta")
  })

  it.each([
    ["another provider's credentials", { auth_identity_id: "authid_1", provider: "google" }, identity()],
    ["no identity id", { provider: "emailpass" }, identity()],
    ["an admin user's identity (no customer id)", { auth_identity_id: "authid_1", provider: "emailpass" }, identity({ app_metadata: { user_id: "user_1" } })],
    ["an identity with no emailpass address", { auth_identity_id: "authid_1", provider: "emailpass" }, identity({ provider_identities: [{ provider: "google", entity_id: "x" }] })],
  ])("%s: nothing", async (_name, data, found) => {
    auth.retrieveAuthIdentity.mockResolvedValue(found)
    await run(data)
    expect(notifyPasswordChanged).not.toHaveBeenCalled()
    expect(confirmAddress).not.toHaveBeenCalled()
  })

  it("a lookup that throws is a log line with the error kind, never an address, and no throw", async () => {
    auth.retrieveAuthIdentity.mockRejectedValue(new TypeError("marta@example.hu not found"))
    await run({ auth_identity_id: "authid_1", provider: "emailpass" })
    expect(notifyPasswordChanged).not.toHaveBeenCalled()
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain("TypeError")
    expect(warnings[0]).not.toContain("marta@example.hu")
  })
})
