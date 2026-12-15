import { GET } from "../route";

/**
 * THE CUSTOMER'S LOYALTY CARD LINKS (card cbbf69e9; barracuda 73905). The OS token opens the links of ANY webshop customer, so this route alone decides whose.
 * What must fail: an id from the query or the body reaching the OS (only the session's `actor_id` may); a signed-out request reaching the OS; the answer
 * without `Cache-Control: no-store`; the OS not set up taken for a card or a crash.
 */
const OS = "https://os.example.test/api/integrations/webshop-wallet";
const apple = "https://os.example.test/api/public/loyalty-wallet/apple/t1";

function call(req: Record<string, unknown>) {
  const headers: Record<string, string> = {};
  let status = 200;
  let json: unknown;
  const res = {
    setHeader: (k: string, v: string) => void (headers[k] = v),
    status: (s: number) => ((status = s), res),
    json: (b: unknown) => void (json = b),
  };
  return GET(req as never, res as never).then(() => ({
    headers,
    status,
    json,
  }));
}

describe("GET /store/customers/me/loyalty-wallet", () => {
  const original = { env: { ...process.env }, fetch: global.fetch };
  afterEach(() => {
    process.env = { ...original.env };
    global.fetch = original.fetch;
  });
  const configured = () => {
    process.env.ACROPORA_OS_WALLET_URL = OS;
    process.env.ACROPORA_OS_WALLET_TOKEN = "tok";
  };

  it("asks the OS for the SESSION's customer only, whatever the query or the body says", async () => {
    configured();
    const fetcher = jest.fn(async () => ({
      status: 200,
      json: async () => ({ card: true, apple, google: null }),
    }));
    global.fetch = fetcher as never;
    const out = await call({
      auth_context: { actor_type: "customer", actor_id: "cus_session" },
      query: { customer_id: "cus_other" },
      body: { customer_id: "cus_other", id: "cus_other" },
      params: { id: "cus_other" },
    });
    expect(out.json).toEqual({ status: "card", apple, google: null });
    expect((fetcher.mock.calls[0] as unknown as [string])[0]).toBe(
      `${OS}/customers/cus_session`,
    );
    expect(JSON.stringify(fetcher.mock.calls)).not.toContain("cus_other");
  });

  it("is no-store, on the answer and on the refusal", async () => {
    configured();
    global.fetch = jest.fn(async () => ({
      status: 200,
      json: async () => ({ card: false }),
    })) as never;
    expect(
      (
        await call({
          auth_context: { actor_type: "customer", actor_id: "cus_1" },
        })
      ).headers["Cache-Control"],
    ).toBe("no-store");
    expect((await call({ auth_context: {} })).headers["Cache-Control"]).toBe(
      "no-store",
    );
  });

  it("a signed-out request is 401 and asks the OS nothing", async () => {
    configured();
    const fetcher = jest.fn();
    global.fetch = fetcher as never;
    for (const req of [
      {},
      { auth_context: {} },
      { auth_context: { actor_id: "" } },
    ]) {
      const out = await call(req);
      expect(out.status).toBe(401);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("an actor that is not a customer is 401 and asks the OS nothing", async () => {
    configured();
    const fetcher = jest.fn();
    global.fetch = fetcher as never;
    for (const actor_type of ["user", "publishable_key", undefined]) {
      const out = await call({
        auth_context: { actor_type, actor_id: "usr_1" },
      });
      expect(out.status).toBe(401);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("the OS not set up is unavailable, not a crash and not a card", async () => {
    delete process.env.ACROPORA_OS_WALLET_URL;
    delete process.env.ACROPORA_OS_WALLET_TOKEN;
    const fetcher = jest.fn();
    global.fetch = fetcher as never;
    expect(
      (
        await call({
          auth_context: { actor_type: "customer", actor_id: "cus_1" },
        })
      ).json,
    ).toEqual({
      status: "unavailable",
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
