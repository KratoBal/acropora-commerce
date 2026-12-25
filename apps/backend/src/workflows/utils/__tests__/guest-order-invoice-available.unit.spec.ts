const requestInvoiceLinks = jest.fn()
jest.mock("../guest-order/invoice-link", () => ({
  invoiceLinkConfig: () => null,
  requestInvoiceLinks: (...args: unknown[]) => requestInvoiceLinks(...args),
}))

import { guestOrderOperations } from "../guest-order/operations"

/*
  WHAT TURNS THIS RED (card 89160116). The page told that there is an invoice when there is none, or that there is none when the
  OS could not be asked (the customer would lose a button that works); a slow OS holding up the order page.
*/
describe("invoiceAvailableOf", () => {
  const ask = () => guestOrderOperations({ resolve: () => ({}) } as never).invoiceAvailableOf("order_1")
  it.each([
    ["an invoice", { kind: "ok", documents: [{}] }, true],
    ["no invoice", { kind: "ok", documents: [] }, false],
    ["the OS failed", { kind: "failed" }, undefined],
    ["not configured", { kind: "not_configured" }, undefined],
  ])("%s", async (_name, outcome, expected) => {
    requestInvoiceLinks.mockResolvedValue(outcome)
    expect(await ask()).toBe(expected)
    expect(requestInvoiceLinks).toHaveBeenLastCalledWith("order_1", null, { timeoutMs: 2500 })
  })
})
