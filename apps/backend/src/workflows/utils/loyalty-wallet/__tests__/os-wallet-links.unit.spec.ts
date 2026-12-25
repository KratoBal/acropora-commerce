import { osWalletConfig, walletLinksOf } from "../os-wallet-links";

/**
 * THE OS WALLET-LINK CLIENT (card cbbf69e9; barracuda 73905). What must fail: the token not sent as Bearer; the customer id not URL-encoded into the path; a link
 * that is not a full https address reaching the customer's browser; a card with no usable link shown as a card; an OS refusal, outage or nonsense taken for "no
 * card" (the customer would be told there is none) instead of "unavailable"; no timeout; the answer cached (it is access to a customer's name and number).
 */
const config = {
  url: "https://os.example.test/api/integrations/webshop-wallet",
  token: "tok",
};
const apple = "https://os.example.test/api/public/loyalty-wallet/apple/t1";
const google = "https://os.example.test/api/public/loyalty-wallet/google/t2";
const answer = (status: number, body: unknown) => async () => ({
  status,
  json: async () => body,
});

describe("walletLinksOf", () => {
  it("asks with the Bearer token, no cache, and the id in the path; gives the links", async () => {
    const fetcher = jest.fn(answer(200, { card: true, apple, google }));
    expect(await walletLinksOf("cus_01ABC", config, fetcher as never)).toEqual({
      status: "card",
      apple,
      google,
    });
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      { method: string; headers: Record<string, string>; cache?: string },
    ];
    expect(url).toBe(
      "https://os.example.test/api/integrations/webshop-wallet/customers/cus_01ABC",
    );
    expect(init.method).toBe("GET");
    expect(init.headers.Authorization).toBe("Bearer tok");
    expect(init.cache).toBe("no-store");
  });

  it("encodes the id into the path, so a hostile one cannot add path segments", async () => {
    const fetcher = jest.fn(answer(200, { card: false }));
    await walletLinksOf("a/../b?x=1", config, fetcher as never);
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe(
      `${config.url}/customers/${encodeURIComponent("a/../b?x=1")}`,
    );
  });

  it("a platform that is not set up stays null, the other is given", async () => {
    expect(
      await walletLinksOf(
        "c",
        config,
        answer(200, { card: true, apple: null, google }) as never,
      ),
    ).toEqual({
      status: "card",
      apple: null,
      google,
    });
  });

  it("card:false is none, not a failure", async () => {
    expect(
      await walletLinksOf("c", config, answer(200, { card: false }) as never),
    ).toEqual({ status: "none" });
  });

  it("a link that is not a full https address is dropped; a card with none left is unavailable, never none", async () => {
    for (const bad of [
      "http://os.example.test/x",
      "javascript:alert(1)",
      "//evil.example/x",
      "/relative",
      "https://",
      5,
      null,
      "https://a.b/x y",
      `https://a.b/${"x".repeat(2001)}`,
    ]) {
      expect(
        await walletLinksOf(
          "c",
          config,
          answer(200, { card: true, apple: bad, google: bad }) as never,
        ),
      ).toEqual({ status: "unavailable" });
    }
    // the wallet is off in the OS (card 50df4bfe): the customer has a card, so they are not told there is none
    expect(
      await walletLinksOf(
        "c",
        config,
        answer(200, { card: true, apple: null, google: null }) as never,
      ),
    ).toEqual({ status: "unavailable" });
    expect(
      await walletLinksOf(
        "c",
        config,
        answer(200, { card: true, apple: "http://x.y/z", google }) as never,
      ),
    ).toEqual({
      status: "card",
      apple: null,
      google,
    });
  });

  it("a refusal, an outage, nonsense or a network error is unavailable, never none", async () => {
    for (const status of [400, 401, 403, 404, 429, 500, 503])
      expect(
        await walletLinksOf(
          "c",
          config,
          answer(status, { card: false }) as never,
        ),
      ).toEqual({ status: "unavailable" });
    for (const body of [null, "x", {}, { card: "yes" }, { card: 1 }])
      expect(
        await walletLinksOf("c", config, answer(200, body) as never),
      ).toEqual({ status: "unavailable" });
    const failing = jest.fn(async () => {
      throw new Error("ECONNREFUSED");
    });
    expect(await walletLinksOf("c", config, failing as never)).toEqual({
      status: "unavailable",
    });
  });

  it("a missing setting or an empty id asks nothing", async () => {
    const fetcher = jest.fn(answer(200, { card: true, apple, google }));
    expect(await walletLinksOf("c", null, fetcher as never)).toEqual({
      status: "unavailable",
    });
    expect(await walletLinksOf("", config, fetcher as never)).toEqual({
      status: "unavailable",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("times out", async () => {
    const hanging = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_, reject) =>
          init.signal.addEventListener("abort", () =>
            reject(new Error("aborted")),
          ),
        ),
    );
    expect(await walletLinksOf("c", config, hanging as never, 10)).toEqual({
      status: "unavailable",
    });
  });
});

describe("osWalletConfig", () => {
  it("needs both settings, and drops a trailing slash", () => {
    expect(osWalletConfig({})).toBeNull();
    expect(
      osWalletConfig({ ACROPORA_OS_WALLET_URL: "https://os.example.test/x" }),
    ).toBeNull();
    expect(osWalletConfig({ ACROPORA_OS_WALLET_TOKEN: "t" })).toBeNull();
    expect(
      osWalletConfig({
        ACROPORA_OS_WALLET_URL: "not a url",
        ACROPORA_OS_WALLET_TOKEN: "t",
      }),
    ).toBeNull();
    // the token goes in a header: only https
    expect(
      osWalletConfig({
        ACROPORA_OS_WALLET_URL: "http://os.example.test/x",
        ACROPORA_OS_WALLET_TOKEN: "t",
      }),
    ).toBeNull();
    expect(
      osWalletConfig({
        ACROPORA_OS_WALLET_URL: " https://os.example.test/x/ ",
        ACROPORA_OS_WALLET_TOKEN: " t ",
      }),
    ).toEqual({
      url: "https://os.example.test/x",
      token: "t",
    });
  });
});
