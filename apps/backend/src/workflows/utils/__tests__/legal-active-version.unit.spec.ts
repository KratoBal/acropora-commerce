import {
  LEGAL_VERSION_FAILURE_MS,
  LEGAL_VERSION_STALE_MS,
  LEGAL_VERSION_TTL_MS,
  createLegalVersionReader,
  legalVersionConfig,
} from "../legal-active-version";

/**
 * THE VERSION THE RECORD CARRIES COMES FROM THE OS, WITH TODAY'S ID AS THE FALLBACK (acrobot 77796). WHAT TURNS IT RED: an unreachable or unconfigured OS stopping the
 * checkout instead of the fallback; the fallback unannounced (`source`); a cached answer asked again inside a minute, or a burst making many requests; a last good answer
 * dropped at the first failure (or kept for ever); an answer that cannot be a live version taken (none marked, the test shop's id, the old shop's id, a path-like string);
 * the token missing from the request; the endpoint derived from the wrong address.
 */
const ENV = {
  ACROPORA_OS_MAIL_RENDER_URL:
    "https://os.example.test/api/integrations/webshop-mail/render",
  ACROPORA_OS_MAIL_TOKEN: "service-token",
};
const FALLBACK = "fogyasztobarat-JPNFMVH0";
const answer = (body: unknown, status = 200) => ({
  status,
  json: async () => body,
});

const reader = (
  fetcher: jest.Mock,
  clock: { t: number },
  env: Record<string, string | undefined> = ENV,
) =>
  createLegalVersionReader({
    env: () => env,
    fetcher: fetcher as never,
    now: () => clock.t,
    timeoutMs: 50,
  });

describe("the endpoint and the token", () => {
  it("is derived from the render URL, with the bearer token", () => {
    expect(legalVersionConfig(ENV)).toEqual({
      url: "https://os.example.test/api/integrations/webshop-legal/active-version",
      token: "service-token",
    });
    expect(
      legalVersionConfig({
        ...ENV,
        ACROPORA_OS_MAIL_RENDER_URL: `${ENV.ACROPORA_OS_MAIL_RENDER_URL}/`,
      })?.url,
    ).toBe(
      "https://os.example.test/api/integrations/webshop-legal/active-version",
    );
  });
  it("can be set directly, and is absent without a token or with a render URL of another shape", () => {
    expect(
      legalVersionConfig({
        ...ENV,
        ACROPORA_OS_LEGAL_VERSION_URL: "https://x.test/v",
      })?.url,
    ).toBe("https://x.test/v");
    expect(
      legalVersionConfig({
        ACROPORA_OS_MAIL_RENDER_URL: ENV.ACROPORA_OS_MAIL_RENDER_URL,
      }),
    ).toBeNull();
    expect(
      legalVersionConfig({
        ...ENV,
        ACROPORA_OS_MAIL_RENDER_URL: "https://os.example.test/other",
      }),
    ).toBeNull();
    expect(
      legalVersionConfig({ ...ENV, ACROPORA_OS_MAIL_RENDER_URL: "" }),
    ).toBeNull();
  });
});

describe("the reader", () => {
  it("takes the OS's active version, asks with the token, and says where it came from", async () => {
    const fetcher = jest.fn(async () =>
      answer({
        version: "fogyasztobarat-JPNFMVH0-r2",
        complete: true,
        locked: false,
      }),
    );
    const result = await reader(fetcher, { t: 1_000_000 })(FALLBACK);
    expect(result).toMatchObject({
      version: "fogyasztobarat-JPNFMVH0-r2",
      source: "os",
      complete: true,
      locked: false,
      reason: null,
    });
    const [url, init] = fetcher.mock.calls[0] as unknown as [
      string,
      { method: string; headers: Record<string, string> },
    ];
    expect(url).toBe(
      "https://os.example.test/api/integrations/webshop-legal/active-version",
    );
    expect(init.method).toBe("GET");
    expect(init.headers.Authorization).toBe("Bearer service-token");
  });

  it("a fresh answer is not asked again; after the TTL it is", async () => {
    const fetcher = jest.fn(async () =>
      answer({ version: FALLBACK, complete: true, locked: false }),
    );
    const clock = { t: 0 };
    const read = reader(fetcher, clock);
    await read(FALLBACK);
    clock.t = LEGAL_VERSION_TTL_MS - 1;
    await read(FALLBACK);
    expect(fetcher).toHaveBeenCalledTimes(1);
    clock.t = LEGAL_VERSION_TTL_MS;
    await read(FALLBACK);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("a burst when the answer is missing makes one request", async () => {
    let release: (v: unknown) => void = () => undefined;
    const fetcher = jest.fn(
      () => new Promise((resolve) => (release = resolve)),
    );
    const read = reader(fetcher, { t: 5 });
    const burst = Promise.all(Array.from({ length: 20 }, () => read(FALLBACK)));
    release(
      answer({
        version: "fogyasztobarat-JPNFMVH0-r2",
        complete: true,
        locked: true,
      }),
    );
    const results = await burst;
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(new Set(results.map((r) => r.version))).toEqual(
      new Set(["fogyasztobarat-JPNFMVH0-r2"]),
    );
  });

  it("not configured: today's id, announced, and no request", async () => {
    const fetcher = jest.fn();
    const result = await reader(fetcher, { t: 0 }, {})(FALLBACK);
    expect(result).toMatchObject({
      version: FALLBACK,
      source: "fallback",
      readAt: null,
    });
    expect(result.reason).toMatch(/nincs beállítva/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    ["a refused token", () => answer({}, 401), /token/],
    ["a server error", () => answer({}, 503), /503/],
    [
      "no connection",
      () => Promise.reject(new Error("ECONNREFUSED")),
      /nem érhető el/,
    ],
    ["none marked active", () => answer({ version: null }), /nincs aktív/],
    [
      "the test shop's id",
      () => answer({ version: "teszt-mod" }),
      /teszt kirakat/,
    ],
    [
      "the old shop's id",
      () => answer({ version: "unas-shop-2026-09-29" }),
      /mai bolt/,
    ],
    [
      "a path-like string",
      () => answer({ version: "../../x" }),
      /nem verzió-azonosító/,
    ],
    ["a non-string", () => answer({ version: 7 }), /nem verzió-azonosító/],
    [
      "an unreadable body",
      () => ({
        status: 200,
        json: async () => Promise.reject(new Error("bad json")),
      }),
      /nincs aktív/,
    ],
  ])(
    "%s: the fallback, with the reason, and the checkout goes on",
    async (_name, make, reason) => {
      const fetcher = jest.fn(async () => make());
      const result = await reader(fetcher as never, { t: 0 })(FALLBACK);
      expect(result).toMatchObject({
        version: FALLBACK,
        source: "fallback",
        complete: null,
        locked: null,
        readAt: null,
      });
      expect(result.reason).toMatch(reason);
    },
  );

  it("a request that never answers falls back at the timeout", async () => {
    const fetcher = jest.fn(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          init.signal.addEventListener("abort", () =>
            reject(new Error("aborted")),
          ),
        ),
    );
    const result = await reader(fetcher as never, { t: 0 })(FALLBACK);
    expect(result).toMatchObject({ source: "fallback" });
    expect(result.reason).toMatch(/időben/);
  });

  it("a failed refresh serves the last good answer for ten minutes (os-stale), then the fallback; a recovery is os again", async () => {
    const good = answer({
      version: "fogyasztobarat-JPNFMVH0-r2",
      complete: true,
      locked: false,
    });
    const fetcher = jest.fn<Promise<unknown>, []>(async () => good);
    const clock = { t: 0 };
    const read = reader(fetcher as never, clock);
    expect((await read(FALLBACK)).source).toBe("os");
    fetcher.mockRejectedValue(new Error("down"));
    clock.t = LEGAL_VERSION_TTL_MS + 1;
    expect(await read(FALLBACK)).toMatchObject({
      version: "fogyasztobarat-JPNFMVH0-r2",
      source: "os-stale",
    });
    clock.t = LEGAL_VERSION_STALE_MS + 1;
    expect(await read(FALLBACK)).toMatchObject({
      version: FALLBACK,
      source: "fallback",
    });
    fetcher.mockResolvedValue(good);
    // the OS is back, but the failure just seen is remembered for twenty seconds: the next read after that window is os again
    clock.t += LEGAL_VERSION_FAILURE_MS;
    expect(await read(FALLBACK)).toMatchObject({
      version: "fogyasztobarat-JPNFMVH0-r2",
      source: "os",
    });
  });

  it("a changed answer after the TTL is taken (an activation reaches the shop)", async () => {
    const fetcher = jest.fn<Promise<unknown>, []>(async () =>
      answer({ version: FALLBACK }),
    );
    const clock = { t: 0 };
    const read = reader(fetcher as never, clock);
    expect((await read(FALLBACK)).version).toBe(FALLBACK);
    fetcher.mockResolvedValue(
      answer({ version: "fogyasztobarat-JPNFMVH0-r2" }),
    );
    clock.t = LEGAL_VERSION_TTL_MS;
    expect((await read(FALLBACK)).version).toBe("fogyasztobarat-JPNFMVH0-r2");
  });

  /*
    A FAILED READ IS REMEMBERED (barracuda, #1200). What turns these red: every call during an outage starting a new request (the checkout waiting the timeout each time, the health endpoint
    reaching the OS on every hit); the failure remembered for ever (a recovery never noticed); the remembered failure answering with the fallback while a young good answer exists; a recovery not noticed after the window.
  */
  it("during an outage the failure is remembered: no new request for twenty seconds, the answer at once, and a request again after", async () => {
    const fetcher = jest.fn<Promise<unknown>, []>(async () => answer({}, 503));
    const clock = { t: 0 };
    const read = reader(fetcher as never, clock);
    expect((await read(FALLBACK)).source).toBe("fallback");
    expect(fetcher).toHaveBeenCalledTimes(1);
    for (const t of [1, 5_000, LEGAL_VERSION_FAILURE_MS - 1]) {
      clock.t = t;
      const again = await read(FALLBACK);
      expect(again).toMatchObject({ version: FALLBACK, source: "fallback" });
      expect(again.reason).toMatch(/503/);
    }
    expect(fetcher).toHaveBeenCalledTimes(1);
    clock.t = LEGAL_VERSION_FAILURE_MS;
    await read(FALLBACK);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("inside the failure window the last good answer is served as os-stale, with no request; a recovery after the window is os again", async () => {
    const good = answer({
      version: "fogyasztobarat-JPNFMVH0-r2",
      complete: true,
      locked: false,
    });
    const fetcher = jest.fn<Promise<unknown>, []>(async () => good);
    const clock = { t: 0 };
    const read = reader(fetcher as never, clock);
    await read(FALLBACK);
    fetcher.mockRejectedValue(new Error("down"));
    clock.t = LEGAL_VERSION_TTL_MS + 1;
    expect(await read(FALLBACK)).toMatchObject({
      version: "fogyasztobarat-JPNFMVH0-r2",
      source: "os-stale",
    });
    const calls = fetcher.mock.calls.length;
    clock.t += 1_000;
    expect(await read(FALLBACK)).toMatchObject({
      version: "fogyasztobarat-JPNFMVH0-r2",
      source: "os-stale",
    });
    expect(fetcher).toHaveBeenCalledTimes(calls);
    fetcher.mockResolvedValue(good);
    clock.t += LEGAL_VERSION_FAILURE_MS;
    expect(await read(FALLBACK)).toMatchObject({ source: "os", reason: null });
    // a failure after the recovery is asked about afresh (one request), not answered from the old one
    fetcher.mockRejectedValue(new Error("down again"));
    clock.t += LEGAL_VERSION_TTL_MS;
    const before = fetcher.mock.calls.length;
    expect((await read(FALLBACK)).source).toBe("os-stale");
    expect(fetcher.mock.calls.length).toBe(before + 1);
  });
});
