import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const deletion = { calls: [] as unknown[], liveAccount: false }
jest.mock("../../../../../../workflows/utils/account-deletion/delete-account", () => ({
  ...jest.requireActual("../../../../../../workflows/utils/account-deletion/delete-account"),
  deleteCustomerAccount: async (customerId: string, by: unknown) => {
    deletion.calls.push({ customerId, by })
    return {
      repeated: false,
      liveAccount: deletion.liveAccount,
      email: "anna@example.hu",
      first_name: "Anna",
      last_name: "Teszt",
      language: "en",
      loyaltyForfeited: 340,
      newsletterLeft: true,
      authIdentitiesDeleted: 0,
      authIdentitiesUnlinked: 0,
      mailsScrubbed: 1,
      os: "sent",
    }
  },
}))
jest.mock("../../../../../../workflows/utils/account-deletion/deps", () => ({ accountDeletionDeps: (_scope: unknown, by: unknown) => by }))
const mails = { calls: [] as unknown[], result: { sent: true } as unknown }
jest.mock("../../../../../../workflows/utils/webshop-mail/account-mails", () => ({
  notifyCustomerDeleted: async (_scope: unknown, input: unknown) => {
    mails.calls.push(input)
    return mails.result
  },
}))

import middlewares from "../../../../../middlewares"
import { POST, STAFF_FORFEIT_REASON } from "../route"
import { AdminDeleteCustomerAccount } from "../validators"

/**
 * AN ACCOUNT DELETED BY THE STAFF (card 73bc282f). What must fail: a signed-in admin let through; another address than the stored one; the
 * stored address said in an answer or in the log; a row that is soft-deleted but still has its address taken for a finished deletion; a guest's
 * record deleted; a repeat that does not say the mail cannot go; the ledger naming the customer instead of the staff member.
 */
const IMPORTED = { unas_identity: "imported", unas_customer_id: "1" }
const ROW = { id: "cus_1", email: "Anna@example.hu", has_account: true, metadata: IMPORTED as Record<string, unknown> | null }

const call = async (over: { row?: Partial<typeof ROW> | null; body?: { email: string; actor: string }; actorType?: string } = {}) => {
  const log: string[] = []
  const reads: unknown[] = []
  const req = {
    params: { id: "cus_1" },
    auth_context: { actor_type: over.actorType ?? "api-key", actor_id: "apk_1" },
    validatedBody: over.body ?? { email: "anna@EXAMPLE.hu", actor: "usr_7" },
    scope: {
      resolve: (key: string) => {
        if (key === Modules.CUSTOMER)
          return {
            listCustomers: async (filter: unknown, config: unknown) => {
              reads.push([filter, config])
              return over.row === null ? [] : [{ ...ROW, ...over.row }]
            },
          }
        if (key === Modules.AUTH) return { listProviderIdentities: async () => [], listAuthVerifications: async () => [] }
        if (key === ContainerRegistrationKeys.LOGGER) return { info: (line: string) => log.push(line) }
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
    json(body: unknown) {
      this.body = body
    },
  }
  await POST(req as never, res as never)
  return { status: res.statusCode, body: res.body as Record<string, unknown>, log, reads }
}

beforeEach(() => {
  deletion.calls = []
  deletion.liveAccount = false
  mails.calls = []
  mails.result = { sent: true }
})

describe("POST /admin/customers/:id/delete-account", () => {
  it("deletes the account, names the staff member in the ledger, mails the customer, and says no address or name", async () => {
    const { status, body, log, reads } = await call()
    expect(status).toBe(200)
    expect(body).toEqual({ deleted: true, repeated: false, loyalty_forfeited: 340, newsletter_left: true, os: "sent", mail: "sent" })
    expect(deletion.calls).toEqual([{ customerId: "cus_1", by: { actor: "usr_7", reason: STAFF_FORFEIT_REASON } }])
    expect(mails.calls).toEqual([{ customer_id: "cus_1", email: "anna@example.hu", name: expect.any(Function), language: "en" }])
    expect(log).toHaveLength(1)
    expect(log[0]).toMatch(/cus_1.*usr_7/)
    expect(log[0]).not.toMatch(/example|Anna|Teszt/i)
    expect(reads).toEqual([[{ id: "cus_1" }, expect.objectContaining({ withDeleted: true })]])
  })

  it("only a secret API key may call it", async () => {
    expect((await call({ actorType: "user" })).status).toBe(403)
    expect(deletion.calls).toEqual([])
  })

  it("another address is refused, also on a row soft-deleted for another reason, and the answer does not say the stored one", async () => {
    for (const row of [{}, { deleted_at: new Date() }]) {
      const { status, body } = await call({ row, body: { email: "bela@example.hu", actor: "usr_7" } })
      expect([status, body.code]).toEqual([409, "email_mismatch"])
      expect(JSON.stringify(body)).not.toMatch(/anna/i)
    }
    expect(deletion.calls).toEqual([])
  })

  it("a deletion that began before is finished without an address to compare, and says that no mail can go", async () => {
    const row = { email: "torolt-cus_1@torolt.invalid", metadata: IMPORTED }
    const { status, body } = await call({ row, body: { email: "barmi@example.hu", actor: "usr_7" } })
    expect(status).toBe(200)
    expect(body).toMatchObject({ deleted: true, repeated: true, mail: "address_gone" })
    expect(deletion.calls).toHaveLength(1)
    expect(mails.calls).toEqual([])
  })

  it("an old row whose address a live account has: nobody is told, and the answer says why", async () => {
    deletion.liveAccount = true
    expect((await call()).body).toMatchObject({ deleted: true, mail: "live_account" })
    expect(mails.calls).toEqual([])
  })

  it("an address nobody confirmed gets no mail, and a mail that did not go is said", async () => {
    expect((await call({ row: { metadata: null } })).body.mail).toBe("address_not_known")
    expect(mails.calls).toEqual([])
    mails.result = { sent: false, reason: "queued" }
    expect((await call()).body.mail).toBe("queued")
  })

  it("a guest's record is refused, an unknown customer is 404", async () => {
    const guest = await call({ row: { has_account: false } })
    expect([guest.status, guest.body.code]).toEqual([400, "no_account"])
    expect((await call({ row: null })).status).toBe(404)
    expect(deletion.calls).toEqual([])
  })
})

describe("the body", () => {
  const ok = { email: " anna@example.hu ", actor: "cmabc123" }
  it("takes an address and an internal id, and nothing else", () => {
    expect(AdminDeleteCustomerAccount.parse(ok)).toEqual({ email: "anna@example.hu", actor: "cmabc123" })
    for (const bad of [
      { ...ok, actor: "kolto@acropora.hu" },
      { ...ok, actor: "" },
      { ...ok, actor: "a".repeat(65) },
      { email: ok.email },
      { actor: ok.actor },
      { ...ok, force: true },
    ])
      expect(AdminDeleteCustomerAccount.safeParse(bad).success).toBe(false)
  })

  it("the route validates it", () => {
    const route = middlewares.routes?.find((r) => String(r.matcher) === "/admin/customers/:id/delete-account")
    expect(route?.middlewares).toHaveLength(1)
  })
})
