import { createRateLimiter } from "../../../../api/store/newsletter-subscriptions/rate-limit"
import type { MailToSend } from "../../webshop-mail/prepare"
import { type StaffCart, STAFF_LINK_METADATA_KEY, type StaffLinkRecord } from "../link"
import { sendStaffCartLink, type SendStaffCartLinkDeps, STAFF_LINK_MAIL_LIMIT } from "../send"
import { openStaffLink, staffLinkHash } from "../token"

const SECRET = "made-up-secret-for-the-staff-link-tests-0000" // scan-secrets: allow - a made-up test value
const NOW = new Date("2027-01-02T10:00:00Z")

const cart: StaffCart = {
  id: "cart_kitalalt_01",
  email: "Teszt.Vevo@example.com",
  customer_id: null,
  completed_at: null,
  metadata: {},
  items: [
    {
      id: "line_1",
      variant_id: "variant_1",
      product_title: "Kitalált <pumpa>",
      variant_title: "Default variant",
      title: "Default variant",
      thumbnail: null,
      quantity: 1,
      unit_price: 12000,
      total: 12000,
    },
  ],
  item_total: 12000,
  total: 12000,
  account_bound: false,
  has_payment_session: false,
  shipping_address: { first_name: "Titkos", address_1: "Próba utca 1.", postal_code: "1111" },
}

const world = (over: Partial<SendStaffCartLinkDeps> = {}) => {
  const written: { key: string; value: StaffLinkRecord }[] = []
  const mails: MailToSend[] = []
  const warnings: string[] = []
  const locked: string[] = []
  const deps: SendStaffCartLinkDeps = {
    config: { secret: SECRET, storefrontUrl: "https://shop.example.com" },
    mailOn: async () => true,
    limit: createRateLimiter(STAFF_LINK_MAIL_LIMIT),
    send: async (mail) => {
      mails.push(mail)
    },
    warn: (message) => warnings.push(message),
    now: () => NOW,
    ...over,
  }
  let holding: string | null = null
  const ops = {
    writeMetadata: async (_id: string, key: string, value: unknown) => {
      // the record is written while the link's lock is held
      locked.push(holding ?? "unlocked")
      written.push({ key, value: value as StaffLinkRecord })
    },
    underLock: async <T>(id: string, job: () => Promise<T>) => {
      holding = id
      try {
        return await job()
      } finally {
        holding = null
      }
    },
  }
  return { deps, ops, written, mails, warnings, locked }
}

const tokenOf = (mail: MailToSend) => /#([A-Za-z0-9_-]+)/.exec(mail.content.text)![1]

describe("sending the link", () => {
  it("mails the link and keeps only its hash", async () => {
    const { deps, ops, written, mails, locked } = world()
    const answer = await sendStaffCartLink(cart, "os_user_1", ops, deps)

    expect(answer).toEqual({ sent: true, expires_at: "2027-01-08T22:59:59.999Z", message: null })
    expect(locked).toEqual([cart.id])
    const [mail] = mails
    expect(mail.to).toBe("Teszt.Vevo@example.com")
    expect(mail.content.text).toContain("https://shop.example.com/hu/kosar-link#")
    const token = tokenOf(mail)
    expect(openStaffLink(token, SECRET)?.cart_id).toBe(cart.id)
    expect(written).toEqual([
      {
        key: STAFF_LINK_METADATA_KEY,
        value: {
          hash: staffLinkHash(token),
          expires_at: "2027-01-08T22:59:59.999Z",
          sent_at: NOW.toISOString(),
          sent_by: "os_user_1",
          wrong: 0,
        },
      },
    ])
    expect(JSON.stringify(written)).not.toContain(token)
    expect(JSON.stringify(answer)).not.toContain(token)
  })

  it("names the items and the sum, and nothing about the person", async () => {
    const { deps, ops, mails } = world()
    await sendStaffCartLink(cart, "os_user_1", ops, deps)
    const { subject, text, html } = mails[0].content
    for (const part of [text, html]) {
      expect(part).toContain("12\u00a0000 Ft")
      for (const secret of ["Titkos", "Próba utca", "1111", "Default variant", "example.com/hu/kosar-link?"]) {
        expect(part).not.toContain(secret)
      }
    }
    expect(html).toContain("Kitalált &lt;pumpa&gt;")
    expect(subject).not.toContain("#")
  })

  it("names a single-variant product once", async () => {
    const { deps, ops, mails } = world()
    const line = { ...cart.items[0], product_title: "Kitalált só", variant_title: "Kitalált só" }
    await sendStaffCartLink({ ...cart, items: [line] }, "os_user_1", ops, deps)
    expect(mails[0].content.text).toContain("1 x Kitalált só:")
    expect(mails[0].content.text).not.toContain("(Kitalált só)")
  })

  it("names a link in the plain text and a button in the HTML mail", async () => {
    const { deps, ops, mails } = world()
    await sendStaffCartLink(cart, "os_user_1", ops, deps)
    expect(mails[0].content.text).toContain("A lenti linken megnyithatod")
    expect(mails[0].content.html).toContain("A lenti gombbal megnyithatod")
    expect(mails[0].content.text).toContain("2027. január 8. végéig")
  })

  it.each([
    [{ postal_code: "1111" }, "az irányítószámodat kérjük", "telefonszámodat"],
    [{ phone: "06 30 111 2222" }, "a telefonszámodat kérjük", "irányítószámodat"],
  ])("asks only for what the cart has (%j)", async (shipping_address, asked, missing) => {
    const { deps, ops, mails } = world()
    await sendStaffCartLink({ ...cart, shipping_address }, "os_user_1", ops, deps)
    expect(mails[0].content.text).toContain(asked)
    expect(mails[0].content.text).not.toContain(missing)
  })

  it("does not mail the same address again within two minutes, whichever cart asks", async () => {
    const { deps, ops, written, mails } = world()
    await sendStaffCartLink(cart, "os_user_1", ops, deps)
    await expect(
      sendStaffCartLink({ ...cart, id: "cart_kitalalt_02", email: "teszt.vevo@example.com" }, "os_user_1", ops, deps)
    ).rejects.toThrow("Két perc")
    expect(mails).toHaveLength(1)
    expect(written).toHaveLength(1)
  })

  it("says so when the mail failed, logs no link, and may be tried again at once", async () => {
    let fail = true
    const sent: MailToSend[] = []
    const { deps, ops, warnings } = world({
      send: async (mail) => {
        if (fail) throw new Error(`provider refused ${mail.content.text}`)
        sent.push(mail)
      },
    })
    expect(await sendStaffCartLink(cart, "os_user_1", ops, deps)).toMatchObject({
      sent: false,
      message: "A levél nem ment el, a korábbi link sem érvényes, küldd újra.",
    })
    expect(warnings).toEqual(["Staff cart cart_kitalalt_01: the link mail failed (Error)"])
    fail = false
    expect((await sendStaffCartLink(cart, "os_user_1", ops, deps)).sent).toBe(true)
    expect(sent).toHaveLength(1)
  })

  it("may be tried again at once when the record could not be written", async () => {
    const { deps, ops, mails } = world()
    const busy = { ...ops, underLock: async () => Promise.reject(new Error("Timed-out acquiring lock.")) }
    await expect(sendStaffCartLink(cart, "os_user_1", busy, deps)).rejects.toThrow("Timed-out")
    expect(mails).toEqual([])
    expect((await sendStaffCartLink(cart, "os_user_1", ops, deps)).sent).toBe(true)
  })

  it.each([
    ["the server has no link secret", { config: null }],
    ["mails are off", { mailOn: async () => false }],
  ])("writes and sends nothing when %s", async (_name, over) => {
    const { deps, ops, written, mails } = world(over)
    await expect(sendStaffCartLink(cart, "os_user_1", ops, deps)).rejects.toThrow()
    expect(written).toEqual([])
    expect(mails).toEqual([])
  })
})
