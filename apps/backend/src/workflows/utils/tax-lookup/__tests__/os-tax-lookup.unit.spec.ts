import {
  answerOf,
  askOsForTaxpayer,
  osTaxLookupConfig,
} from "../os-tax-lookup";

const CONFIG = {
  url: "https://os.test/integrations/webshop-tax/taxpayer",
  token: "tok",
};
const FOUND = {
  valid: true,
  data: {
    name: "Minta Kft.",
    taxNumber: "10773381-2-44",
    address: {
      postalCode: "1111",
      city: "Budapest",
      line1: "Minta utca 7.",
      country: "HU",
    },
  },
};
const reply = (status: number, body: unknown) => async () => ({
  status,
  json: async () => body,
});

/**
 * The shop's ask to the OS, and what leaves it. WHAT TURNS THIS RED: the token missing from the call or sent to the wrong address; an OS answer passing
 * through as half a company (a name without an address of the right shape, or an address with a missing part); the tax number or any NAV field beyond name
 * and address leaving the file; a refusal, an odd body or a timeout looking like `not_found` (the buyer would be told their number is unknown);
 * the settings accepting a half-set pair.
 */
describe("osTaxLookupConfig", () => {
  it("needs both the address and the token, and strips a trailing slash", () => {
    expect(
      osTaxLookupConfig({
        ACROPORA_OS_TAX_LOOKUP_URL: "https://os.test/x/",
        ACROPORA_OS_TAX_TOKEN: "t",
      }),
    ).toEqual({
      url: "https://os.test/x",
      token: "t",
    });
    expect(
      osTaxLookupConfig({ ACROPORA_OS_TAX_LOOKUP_URL: "https://os.test/x" }),
    ).toBeNull();
    expect(osTaxLookupConfig({ ACROPORA_OS_TAX_TOKEN: "t" })).toBeNull();
    expect(
      osTaxLookupConfig({
        ACROPORA_OS_TAX_LOOKUP_URL: "ftp://x",
        ACROPORA_OS_TAX_TOKEN: "t",
      }),
    ).toBeNull();
    expect(osTaxLookupConfig({})).toBeNull();
  });
});

describe("answerOf", () => {
  it("a found company carries its name and address, and nothing else", () => {
    expect(answerOf(FOUND)).toEqual({
      status: "found",
      name: "Minta Kft.",
      address: {
        postal_code: "1111",
        city: "Budapest",
        line1: "Minta utca 7.",
      },
    });
  });

  it("a found company with no usable address still fills its name, with no half address", () => {
    expect(
      answerOf({
        valid: true,
        data: { name: "Minta Kft.", taxNumber: "x", address: null },
      }),
    ).toEqual({
      status: "found",
      name: "Minta Kft.",
      address: null,
    });
    expect(
      answerOf({
        valid: true,
        data: {
          name: "Minta Kft.",
          address: { postalCode: "1111", city: "", line1: "x" },
        },
      }),
    ).toEqual({ status: "found", name: "Minta Kft.", address: null });
  });

  it("not valid is not_found, a validity NAV did not state is unknown, anything odd is unavailable", () => {
    expect(answerOf({ valid: false, data: null })).toEqual({
      status: "not_found",
    });
    expect(
      answerOf({ valid: false, validityUnknown: true, data: null }),
    ).toEqual({ status: "unknown" });
    for (const odd of [
      null,
      undefined,
      "x",
      5,
      {},
      { valid: "yes" },
      { valid: true, data: null },
      { valid: true, data: { name: "  " } },
    ])
      expect(answerOf(odd)).toEqual({ status: "unavailable" });
  });
});

describe("askOsForTaxpayer", () => {
  it("asks the OS with the bearer token for the core, and gives the answer", async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fetcher = async (
      url: string,
      init: { headers: Record<string, string> },
    ) => {
      calls.push({ url, headers: init.headers });
      return { status: 200, json: async () => FOUND };
    };
    const answer = await askOsForTaxpayer("10773381", CONFIG, fetcher as never);
    expect(answer.status).toBe("found");
    expect(calls).toEqual([
      {
        url: `${CONFIG.url}/10773381`,
        headers: { Authorization: "Bearer tok" },
      },
    ]);
  });

  it("no settings: unavailable, and nothing is asked", async () => {
    let asked = 0;
    const fetcher = async () => (
      asked++,
      { status: 200, json: async () => FOUND }
    );
    expect(await askOsForTaxpayer("10773381", null, fetcher as never)).toEqual({
      status: "unavailable",
    });
    expect(asked).toBe(0);
  });

  it("a 429 is busy; a 400, 401, 403, 5xx, a body that is not JSON, a connection error and a timeout are unavailable (never not_found)", async () => {
    expect(
      await askOsForTaxpayer("10773381", CONFIG, reply(429, {}) as never),
    ).toEqual({ status: "busy" });
    for (const status of [400, 401, 403, 404, 500, 503])
      expect(
        await askOsForTaxpayer(
          "10773381",
          CONFIG,
          reply(status, FOUND) as never,
        ),
      ).toEqual({ status: "unavailable" });
    const notJson = async () => ({
      status: 200,
      json: async () => {
        throw new Error("not json");
      },
    });
    expect(
      await askOsForTaxpayer("10773381", CONFIG, notJson as never),
    ).toEqual({ status: "unavailable" });
    const refused = async () => {
      throw new Error("ECONNREFUSED");
    };
    expect(
      await askOsForTaxpayer("10773381", CONFIG, refused as never),
    ).toEqual({ status: "unavailable" });
    const slow = (_url: string, init: { signal: AbortSignal }) =>
      new Promise<never>((_resolve, reject) =>
        init.signal.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      );
    expect(
      await askOsForTaxpayer("10773381", CONFIG, slow as never, 20),
    ).toEqual({ status: "unavailable" });
  });
});
