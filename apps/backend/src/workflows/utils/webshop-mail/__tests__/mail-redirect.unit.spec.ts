import { deliverShopMail } from "../deliver"
import type { MailToSend } from "../prepare"
import { collectedMailKept, mailAsSent, sendShopMail } from "../send"
import {
  isProductionShop,
  testMailModules,
  webshopMailBlockedWithoutRedirect,
  webshopMailGuardLine,
  webshopMailRedirect,
} from "../../webshop-mail-config"

/*
  WHAT TURNS THIS RED (acrobot 41809): a redirect that does not change the recipient; a redirect that
  loses the original recipient (the subject and both bodies must name it); a value that is set but not
  one address and still reaches the notification module (it must stop, not fall back to the customer);
  a blank value that counts as a redirect; the redirect applied on one delivery path but not the other;
  the idempotency key, template or resource changed by the redirect.
*/
const mail: MailToSend = {
  to: "vevo@example.test",
  template: "order-placed",
  trigger: "order-placed:o1",
  idempotency_key: "order-placed:order_42",
  resource_id: "order_42",
  content: { subject: "Rendelés visszaigazolás", text: "Köszönjük!", html: "<p>Köszönjük!</p>" },
}

const REDIRECT = "ACROPORA_WEBSHOP_MAIL_REDIRECT_TO"

const notifications = () => {
  const sent: Array<Record<string, unknown>> = []
  return {
    sent,
    module: {
      createNotifications: async (n: Record<string, unknown>) => {
        sent.push(n)
      },
    },
  }
}

// the REDIRECT measured here is the old way of a test shop; a test shop now collects by default (the collector cases are below)
const OLD_WAY = { ACROPORA_WEBSHOP_MAIL_SINK: "redirect" }

/** The mail as it leaves; a collected mail has no "as it leaves", so asking for one fails the test. */
const sendOut = (m: Parameters<typeof mailAsSent>[0], env: NodeJS.ProcessEnv) => {
  const out = mailAsSent(m, env)
  if (out.kind !== "send") throw new Error("the mail was collected, not sent")
  return out
}

const containerOf = (notification: unknown) => ({
  resolve: (key: string) => {
    if (key === "notification") return notification
    throw new Error(`not in this test: ${key}`)
  },
})

describe("webshopMailRedirect", () => {
  it("reads unset and blank as off, one address as a redirect, anything else as invalid", () => {
    expect(webshopMailRedirect({})).toEqual({ kind: "off" })
    expect(webshopMailRedirect({ ...OLD_WAY, [REDIRECT]: "" })).toEqual({ kind: "off" })
    expect(webshopMailRedirect({ ...OLD_WAY, [REDIRECT]: "   " })).toEqual({ kind: "off" })
    expect(webshopMailRedirect({ ...OLD_WAY, [REDIRECT]: " teszt@acropora.hu " })).toEqual({ kind: "to", address: "teszt@acropora.hu" })
    for (const bad of [
      "nem-cim",
      "a@b",
      "a@b.hu, c@d.hu",
      "a@b.hu;c@d.hu",
      "a@b.hu,c@d.hu",
      "a@b.hu c@d.hu",
      "Név <a@b.hu>",
      "@b.hu",
      "a@.hu",
    ])
      expect(webshopMailRedirect({ ...OLD_WAY, [REDIRECT]: bad })).toEqual({ kind: "invalid" })
  })
})

describe("mailAsSent", () => {
  it("without a redirect the mail is exactly what was built", () => {
    expect(sendOut(mail, { ACROPORA_SHOP_ENV: "production" })).toEqual({ kind: "send", to: mail.to, content: mail.content })
    expect(sendOut(mail, { ...OLD_WAY, [REDIRECT]: "  ", ACROPORA_SHOP_ENV: "production" })).toEqual({ kind: "send", to: mail.to, content: mail.content })
  })

  it("with a redirect the recipient is replaced, and the original is named in the subject, the text and the html", () => {
    const sent = sendOut(mail, { ...OLD_WAY, [REDIRECT]: "teszt@acropora.hu" })
    expect(sent.to).toBe("teszt@acropora.hu")
    expect(sent.content.subject).toBe("[TESZT: az eredeti címzett vevo@example.test] Rendelés visszaigazolás")
    expect(sent.content.text.startsWith("TESZT: az eredeti címzett vevo@example.test\n\n")).toBe(true)
    expect(sent.content.text.endsWith("Köszönjük!")).toBe(true)
    expect(sent.content.html).toContain("vevo@example.test")
    expect(sent.content.html.endsWith("<p>Köszönjük!</p>")).toBe(true)
  })

  it("escapes the original recipient in the html banner", () => {
    const odd = { ...mail, to: 'a"<b>@x.test' }
    expect(sendOut(odd, { ...OLD_WAY, [REDIRECT]: "teszt@acropora.hu" }).content.html).not.toContain("<b>")
  })

  it("a set but unreadable value stops the mail instead of falling back to the customer", () => {
    expect(() => sendOut(mail, { ...OLD_WAY, [REDIRECT]: "nem-cim" })).toThrow(/not sent/)
    expect(() => sendOut(mail, { ...OLD_WAY, [REDIRECT]: "a@b.hu, c@d.hu" })).toThrow(/not sent/)
  })
})

describe("sendShopMail with the redirect", () => {
  it("hands the notification module the redirect address and keeps the key, template and resource", async () => {
    const n = notifications()
    await sendShopMail(containerOf(n.module), mail, { ...OLD_WAY, [REDIRECT]: "teszt@acropora.hu" })
    expect(n.sent).toHaveLength(1)
    expect(n.sent[0]).toMatchObject({
      to: "teszt@acropora.hu",
      channel: "email",
      template: "order-placed",
      idempotency_key: "order-placed:order_42",
      resource_id: "order_42",
      resource_type: "order",
    })
  })

  it("never calls the notification module for an unreadable value", async () => {
    const n = notifications()
    await expect(sendShopMail(containerOf(n.module), mail, { ...OLD_WAY, [REDIRECT]: "nem-cim" })).rejects.toThrow(/not sent/)
    expect(n.sent).toHaveLength(0)
  })
})

describe("deliverShopMail with the redirect (the built-in path)", () => {
  it("sends to the redirect address", async () => {
    const n = notifications()
    const container = { resolve: () => n.module } as never
    await deliverShopMail(container, mail, { ...OLD_WAY, [REDIRECT]: "teszt@acropora.hu" })
    expect(n.sent[0]).toMatchObject({ to: "teszt@acropora.hu" })
  })
})

/**
 * THE NOT-PRODUCTION GUARD (acrobot 75952): a shop is production only with `ACROPORA_SHOP_ENV=production`; without it and without a redirect nothing is sent. WHAT FAILS: if a test shop with no redirect
 * mails the real recipient (default or explicit non-production value); if the production shop is blocked; if a redirect on a test shop stops working; if the startup line prints an address.
 */
describe("the not-production guard", () => {
  const ENV = "ACROPORA_SHOP_ENV"
  const mail = {
    to: "vevo@example.hu",
    content: { subject: "Tárgy", text: "Szöveg", html: "<p>Szöveg</p>" },
  }

  it("only the exact value 'production' is a production shop", () => {
    expect(isProductionShop({ [ENV]: "production" })).toBe(true)
    expect(isProductionShop({ [ENV]: " production " })).toBe(true)
    for (const v of [undefined, "", "prod", "Production", "test", "staging"])
      expect(isProductionShop(v === undefined ? {} : { [ENV]: v })).toBe(false)
  })

  it.each([OLD_WAY, { ...OLD_WAY, [ENV]: "test" }, { ...OLD_WAY, [ENV]: "staging", [REDIRECT]: "  " }])(
    "a not-production shop without a redirect does not send to the real recipient (%j)",
    (env) => {
      expect(webshopMailBlockedWithoutRedirect(env)).toBe(true)
      expect(() => sendOut(mail, env)).toThrow(/not a production shop/)
    }
  )

  it("a not-production shop WITH a redirect sends to the redirect address only", () => {
    const sent = sendOut(mail, { ...OLD_WAY, [REDIRECT]: "teszt@acropora.hu" })
    expect(sent.to).toBe("teszt@acropora.hu")
    expect(sent.content.subject).toContain("vevo@example.hu")
  })

  it("the production shop mails the real recipient without a redirect", () => {
    expect(webshopMailBlockedWithoutRedirect({ [ENV]: "production" })).toBe(false)
    expect(sendOut(mail, { [ENV]: "production" })).toEqual({ kind: "send", to: mail.to, content: mail.content })
  })

  it("an invalid redirect still stops the mail, production or not", () => {
    expect(() => sendOut(mail, { [ENV]: "production", [REDIRECT]: "nem-cim" })).toThrow(/not sent/)
  })

  it("the startup line says the redirect, the production mark and the verdict, with the NUMBER of addresses and never an address", () => {
    const test = webshopMailGuardLine(OLD_WAY)
    expect(test).toContain("átirányítás: ki (0 cím)")
    expect(test).toContain("éles bolt (ACROPORA_SHOP_ENV=production): nem")
    expect(test).toContain("KÜLDÉS LETILTVA")
    const redirected = webshopMailGuardLine({ ...OLD_WAY, [REDIRECT]: "titkos.cim@acropora.hu" })
    expect(redirected).toContain("átirányítás: be (1 cím)")
    expect(redirected).not.toContain("titkos.cim")
    expect(redirected).not.toContain("LETILTVA")
    const invalid = webshopMailGuardLine({ ...OLD_WAY, [REDIRECT]: "a@b.hu, c@d.hu" })
    expect(invalid).toContain("ÉRVÉNYTELEN (2 bejegyzés")
    expect(invalid).not.toContain("a@b.hu")
    expect(invalid).toContain("KÜLDÉS LETILTVA")
    const live = webshopMailGuardLine({ [ENV]: "production" })
    expect(live).toContain("éles bolt (ACROPORA_SHOP_ENV=production): igen")
    expect(live).toContain("a vevőkhöz mennek")
  })
})

/*
  THE TEST MAIL COLLECTOR (acrobot 76657, task teszt-levelgyujto-commerce). WHAT TURNS THIS RED: a test shop mail reaching the
  notification module by default (it must be collected); a missing or mistyped sink sending; the production shop collecting (or
  even resolving the collector), whatever the sink says; the collector getting the redirect address instead of the real recipient,
  or losing the key, template or resource; a test shop without the collector sending instead of failing; "already sent" asked from
  the notification module on a collecting shop.
*/
describe("the test mail collector", () => {
  const collectorAndNotifications = () => {
    const kept: Array<Record<string, unknown>> = []
    const sent: Array<Record<string, unknown>> = []
    const container = {
      resolve: (key: string) => {
        if (key === "test_mail") return { capture: async (m: Record<string, unknown>) => (kept.push(m), { id: "tmail_1", kept: true }) }
        if (key === "notification") return { createNotifications: async (n: Record<string, unknown>) => void sent.push(n) }
        throw new Error(`not in this test: ${key}`)
      },
    }
    return { kept, sent, container }
  }

  it.each([{}, { ACROPORA_WEBSHOP_MAIL_SINK: "" }, { ACROPORA_WEBSHOP_MAIL_SINK: "collect" }, { ACROPORA_WEBSHOP_MAIL_SINK: "redirct" }, { [REDIRECT]: "teszt@acropora.hu" }, { ACROPORA_SHOP_ENV: "staging" }])(
    "a test shop collects by default, nothing reaches the notification module (%j)",
    async (env) => {
      const { kept, sent, container } = collectorAndNotifications()
      expect(mailAsSent(mail, env)).toEqual({ kind: "collect" })
      await sendShopMail(container, mail, env)
      expect(sent).toHaveLength(0)
      expect(kept).toEqual([
        {
          template: "order-placed",
          trigger_type: "order-placed:o1",
          resource_type: "order",
          resource_id: "order_42",
          idempotency_key: "order-placed:order_42",
          to: "vevo@example.test",
          subject: mail.content.subject,
          text: mail.content.text,
          html: mail.content.html,
        },
      ])
    }
  )

  it.each([undefined, "collect", "redirect"])("the production shop never collects, the sink is ignored (%s)", async (sink) => {
    const { kept, sent, container } = collectorAndNotifications()
    const env = { ACROPORA_SHOP_ENV: "production", ...(sink === undefined ? {} : { ACROPORA_WEBSHOP_MAIL_SINK: sink }) }
    await sendShopMail(container, mail, env)
    expect(kept).toHaveLength(0)
    expect(sent).toEqual([expect.objectContaining({ to: "vevo@example.test", idempotency_key: "order-placed:order_42" })])
    expect(testMailModules(env)).toEqual([])
  })

  it("a test shop loads the collector module; without it a mail fails, it is never sent instead", async () => {
    expect(testMailModules({})).toEqual([{ resolve: "./src/modules/test-mail" }])
    const sent: unknown[] = []
    const container = {
      resolve: (key: string) => {
        if (key === "notification") return { createNotifications: async (n: unknown) => void sent.push(n) }
        throw new Error(`${key} is not registered`)
      },
    }
    await expect(sendShopMail(container, mail, {})).rejects.toThrow(/test_mail is not registered/)
    expect(sent).toHaveLength(0)
  })

  it("'already sent' on a collecting shop is the collector's kept row", async () => {
    const asked: unknown[] = []
    const container = {
      resolve: (key: string) => {
        if (key !== "test_mail") throw new Error(`not in this test: ${key}`)
        return { listTestMails: async (filters: Record<string, unknown>) => (asked.push(filters), filters.idempotency_key === "k1" ? [{ id: "tmail_1" }] : []) }
      },
    }
    expect(await collectedMailKept(container, { idempotency_key: "k1" })).toBe(true)
    expect(await collectedMailKept(container, { idempotency_key: "k2" })).toBe(false)
    expect(asked).toEqual([{ idempotency_key: "k1" }, { idempotency_key: "k2" }])
  })

  it("the startup line of a collecting shop says so, without an address", () => {
    const line = webshopMailGuardLine({ [REDIRECT]: "titkos.cim@acropora.hu" })
    expect(line).toContain("TESZT-GYŰJTŐ")
    expect(line).not.toContain("titkos.cim")
    expect(webshopMailBlockedWithoutRedirect({})).toBe(false)
  })
})
