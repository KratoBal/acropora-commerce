import { notifyOsCustomerDeleted, osCustomerDeletedConfig } from "../os-notify"

/**
 * THE OS IS TOLD (acrobot 76152, decision A). What must fail: a call without the settings; the token missing from the header or the customer id from
 * the body; a non-2xx answer or a thrown fetch counted as sent.
 */
describe("notifyOsCustomerDeleted", () => {
  const config = { url: "https://os.example/api/webshop-customers/deleted", token: "tok" }

  it("without the settings nothing is sent", async () => {
    expect(osCustomerDeletedConfig({ ACROPORA_OS_MAIL_TOKEN: "tok" })).toBeNull()
    expect(osCustomerDeletedConfig({ ACROPORA_OS_CUSTOMER_DELETED_URL: config.url })).toBeNull()
    expect(osCustomerDeletedConfig({ ACROPORA_OS_CUSTOMER_DELETED_URL: config.url, ACROPORA_OS_MAIL_TOKEN: "tok" })).toEqual(config)
    const fetcher = jest.fn()
    expect(await notifyOsCustomerDeleted("cus_1", null, fetcher)).toEqual({ result: "skipped", status: null, message: null })
    expect(fetcher).not.toHaveBeenCalled()
  })

  it("posts the customer id with the token, and a 2xx is sent", async () => {
    const fetcher = jest.fn(async () => ({ status: 204 }))
    expect((await notifyOsCustomerDeleted("cus_1", config, fetcher)).result).toBe("sent")
    expect(fetcher).toHaveBeenCalledWith(
      config.url,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer tok" }),
        body: JSON.stringify({ customer_id: "cus_1" }),
      })
    )
  })

  it("a refusal or a network error is failed, with the reason", async () => {
    expect(await notifyOsCustomerDeleted("cus_1", config, async () => ({ status: 403 }))).toEqual({
      result: "failed",
      status: 403,
      message: "Az OS 403 kóddal válaszolt.",
    })
    const down = await notifyOsCustomerDeleted("cus_1", config, async () => {
      throw new Error("ECONNREFUSED")
    })
    expect(down).toEqual({ result: "failed", status: null, message: "ECONNREFUSED" })
  })
})
