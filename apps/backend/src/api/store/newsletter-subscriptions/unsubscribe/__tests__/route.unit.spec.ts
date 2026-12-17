import { POST } from "../route"

const notifyNewsletterUnsubscribed = jest.fn()
jest.mock("../../../../../workflows/utils/webshop-mail/account-mails", () => ({
  notifyNewsletterUnsubscribed: (...args: unknown[]) => notifyNewsletterUnsubscribed(...args),
}))

/*
  WHAT TURNS THIS RED (card cdb171a9; Balázs's UNAS text 10). A second leaving that mails again; a mail for a token that matched no row; the visitor's answer
  carrying the address or anything but the result; a mail that fails (or rejects) failing the leaving; the mail awaited (the answer slower for a first leaving than for a repeat).
*/
const call = async (outcome: unknown) => {
  const service = { unsubscribeByTokenWithRow: jest.fn().mockResolvedValue(outcome) }
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() }
  await POST({ scope: { resolve: () => service }, validatedBody: { token: "tok" } } as never, res as never)
  return { res, service }
}
const row = { id: "nl_1", email: "marta@example.hu", name: "Kiss Márta", consent_language: "hu" }

beforeEach(() => notifyNewsletterUnsubscribed.mockReset().mockResolvedValue({ sent: true }))

describe("POST /store/newsletter-subscriptions/unsubscribe", () => {
  it("the first leaving mails the row's address; the answer is the result and nothing else", async () => {
    const { res } = await call({ result: "unsubscribed", changed: true, row })
    expect(res.json).toHaveBeenCalledWith({ result: "unsubscribed" })
    expect(notifyNewsletterUnsubscribed).toHaveBeenCalledTimes(1)
    expect(notifyNewsletterUnsubscribed.mock.calls[0][1]).toMatchObject({
      row_id: "nl_1",
      email: "marta@example.hu",
      name: "Kiss Márta",
      language: "hu",
      left_at: expect.any(Number),
    })
  })

  it("a repeated leaving and an unknown token mail nothing", async () => {
    await call({ result: "unsubscribed", changed: false, row })
    const invalid = await call({ result: "invalid", changed: false })
    expect(invalid.res.json).toHaveBeenCalledWith({ result: "invalid" })
    expect(notifyNewsletterUnsubscribed).not.toHaveBeenCalled()
  })

  it("a mail that rejects does not fail the leaving, and the answer does not wait for the mail", async () => {
    let finish: (() => void) | undefined
    notifyNewsletterUnsubscribed.mockReturnValue(new Promise((resolve) => (finish = () => resolve({ sent: true }))))
    const { res } = await call({ result: "unsubscribed", changed: true, row })
    expect(res.json).toHaveBeenCalledWith({ result: "unsubscribed" })
    finish?.()
    notifyNewsletterUnsubscribed.mockRejectedValue(new Error("down"))
    const again = await call({ result: "unsubscribed", changed: true, row })
    expect(again.res.json).toHaveBeenCalledWith({ result: "unsubscribed" })
  })
})
