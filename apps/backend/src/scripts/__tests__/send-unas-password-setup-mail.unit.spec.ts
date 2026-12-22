import { Modules } from "@medusajs/framework/utils"

import { COMMERCE_SETTINGS_MODULE } from "../../modules/commerce-settings"

import { TEST_MAIL_MODULE } from "../../modules/test-mail"
import { WEBSHOP_MAIL_OUTBOX_MODULE } from "../../modules/webshop-mail-outbox"
import { renderWithOs } from "../../workflows/utils/webshop-mail/os-mail-render"
import sendUnasPasswordSetupMail from "../send-unas-password-setup-mail"

jest.mock("../../workflows/utils/webshop-mail/os-mail-render", () => ({
  ...jest.requireActual("../../workflows/utils/webshop-mail/os-mail-render"),
  renderWithOs: jest.fn(),
}))

/**
 * The whole run on a collecting shop. WHAT TURNS THIS RED: a plan that sends or reserves; an apply that goes on a wrong count or with
 * the lazy transfer on; a second run mailing whoever the first one did; an address or a name in the output.
 */
const saved = { ...process.env }
let lines: string[]
let collected: { to: string }[]
let states: Map<string, string>
/** the reset mail's switch row as the shop keeps it; none: the environment decides */
let resetRows: { value: unknown }[]
const reserve = jest.fn(async (key: string) => !states.has(key) && Boolean(states.set(key, "sending")))

const container = {
  resolve: (key: string) => {
    if (key === Modules.CUSTOMER)
      return {
        listCustomers: async () =>
          [1, 2].map((n) => ({ id: `cus_${n}`, email: `vevo${n}@example.test`, first_name: "Anna", last_name: "Kiss", metadata: { unas_customer_id: String(n) } })),
      }
    if (key === Modules.AUTH) return { listProviderIdentities: async () => [] }
    if (key === COMMERCE_SETTINGS_MODULE) return { listCommerceSettings: async () => resetRows }
    if (key === WEBSHOP_MAIL_OUTBOX_MODULE)
      return {
        reserveUnasClosing: reserve,
        settleUnasClosing: async (k: string, outcome: string) => Boolean(states.set(k, outcome)),
        unasClosingStates: async () => new Map(states),
      }
    if (key === TEST_MAIL_MODULE) return { capture: async (mail: { to: string }) => void collected.push(mail) }
    return { warn: () => undefined, info: () => undefined, error: () => undefined }
  },
}
const run = (input: unknown) =>
  sendUnasPasswordSetupMail({ container, args: [Buffer.from(JSON.stringify(input)).toString("base64")] } as never)

beforeEach(() => {
  lines = []
  collected = []
  states = new Map()
  resetRows = []
  reserve.mockClear()
  jest.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line))
  jest.mocked(renderWithOs).mockResolvedValue({ ok: true, subject: "Jelszó", text: "szöveg", html: "<p>szöveg</p>" } as never)
  Object.assign(process.env, {
    ACROPORA_SHOP_ENV: "test",
    ACROPORA_WEBSHOP_MAIL_COLLECT: "on",
    ACROPORA_WEBSHOP_MAIL_REDIRECT_TO: "",
    ACROPORA_UNAS_LAZY_PASSWORD: "",
    ACROPORA_UNAS_PASSWORD_SETUP_MAIL: "on",
    ACROPORA_UNAS_PASSWORD_SETUP_SENDER: "webshop@example.test",
    ACROPORA_OS_MAIL_RENDER_URL: "https://os.example.test/render",
    ACROPORA_OS_MAIL_TOKEN: "t".repeat(32),
    BREVO_API_KEY: "key",
    ACROPORA_STOREFRONT_URL: "https://shop.example.test",
    ACROPORA_PASSWORD_RESET_MAIL: "on",
    ACROPORA_WEBSHOP_MAIL: "on",
    GMAIL_WEBSHOP_CLIENT_ID: "id",
    GMAIL_WEBSHOP_CLIENT_SECRET: "secret",
    GMAIL_WEBSHOP_REFRESH_TOKEN: "refresh",
    ACROPORA_WEBSHOP_MAIL_RENDERER: "os",
  })
})
afterEach(() => {
  jest.restoreAllMocks()
  process.env = { ...saved }
})

it("a plan counts, reserves nothing and sends nothing", async () => {
  await run({ mode: "plan" })
  expect(lines).toHaveLength(1)
  expect(lines[0]).toContain('"eligible":2')
  expect(reserve).not.toHaveBeenCalled()
  expect(collected).toEqual([])
})

it("refuses a wrong count and a running lazy transfer before anything is reserved", async () => {
  await expect(run({ mode: "apply", confirm_count: 1 })).rejects.toThrow("eligible 2")
  process.env.ACROPORA_UNAS_LAZY_PASSWORD = "on"
  await expect(run({ mode: "apply", confirm_count: 2 })).rejects.toThrow("still on")
  expect(reserve).not.toHaveBeenCalled()
  expect(collected).toEqual([])
})

it.each([
  ["the row is 0 although the environment says on", "on", [{ value: 0 }]],
  ["there is no row and the environment switch is off", "", []],
])("refuses, and reserves nothing, when the password-reset mail would not go: %s", async (_case, env, rows) => {
  process.env.ACROPORA_PASSWORD_RESET_MAIL = env
  resetRows = rows
  await expect(run({ mode: "apply", confirm_count: 2 })).rejects.toThrow("password-reset mail would not go (switch_off)")
  expect(lines[0]).toContain('"reset_mail":"switch_off"')
  expect(reserve).not.toHaveBeenCalled()
  expect(collected).toEqual([])
})

it("a row of 1 lets the reset mail go although the environment switch is off", async () => {
  process.env.ACROPORA_PASSWORD_RESET_MAIL = ""
  resetRows = [{ value: 1 }]
  await run({ mode: "plan" })
  expect(lines[0]).toContain('"reset_mail":"yes"')
})

it("sends once each; run again, it sends nothing more, and no line carries an address or a name", async () => {
  await run({ mode: "apply", confirm_count: 2 })
  expect(collected.map((m) => m.to)).toEqual(["vevo1@example.test", "vevo2@example.test"])
  await run({ mode: "apply", confirm_count: 0 })
  expect(collected).toHaveLength(2)
  expect(lines.join("\n")).toContain('"already_mailed":2')
  expect(lines.join("\n")).not.toContain("example.test")
  expect(lines.join("\n")).not.toContain("Kiss")
})
