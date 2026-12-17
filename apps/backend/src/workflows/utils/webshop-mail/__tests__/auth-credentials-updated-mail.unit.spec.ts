import authCredentialsUpdatedMail, { config } from "../../../../subscribers/auth-credentials-updated-mail"

const notifyPasswordChanged = jest.fn()
jest.mock("../account-mails", () => ({ notifyPasswordChanged: (...args: unknown[]) => notifyPasswordChanged(...args) }))

/*
  WHAT TURNS THIS RED (card cdb171a9). A notice for an ADMIN user's reset or another provider's credentials (a customer's mailbox told about something it did not
  do); a notice with no address to send it to; the subscriber on a wrong event; a lookup that throws taking the event down or logging an address.
*/
const identity = (over: Record<string, unknown> = {}) => ({
  app_metadata: { customer_id: "cus_1" },
  provider_identities: [{ provider: "emailpass", entity_id: "marta@example.hu" }],
  ...over,
})
const auth = { retrieveAuthIdentity: jest.fn() }
const warnings: string[] = []
const container = { resolve: (key: string) => (key === "auth" ? auth : { warn: (message: string) => warnings.push(message) }) } as never
const run = (data: Record<string, unknown>) => authCredentialsUpdatedMail({ event: { name: "auth.credentials_updated", data }, container } as never)

beforeEach(() => {
  notifyPasswordChanged.mockReset().mockResolvedValue({ sent: true })
  auth.retrieveAuthIdentity.mockReset().mockResolvedValue(identity())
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

  it.each([
    ["another provider's credentials", { auth_identity_id: "authid_1", provider: "google" }, identity()],
    ["no identity id", { provider: "emailpass" }, identity()],
    ["an admin user's identity (no customer id)", { auth_identity_id: "authid_1", provider: "emailpass" }, identity({ app_metadata: { user_id: "user_1" } })],
    ["an identity with no emailpass address", { auth_identity_id: "authid_1", provider: "emailpass" }, identity({ provider_identities: [{ provider: "google", entity_id: "x" }] })],
  ])("%s: nothing", async (_name, data, found) => {
    auth.retrieveAuthIdentity.mockResolvedValue(found)
    await run(data)
    expect(notifyPasswordChanged).not.toHaveBeenCalled()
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
