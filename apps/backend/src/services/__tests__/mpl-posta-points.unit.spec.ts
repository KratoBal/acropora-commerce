import { MPL_API_HOSTS, MplPostaPointsService, mplApiConfig, POSTA_SEARCH_BUDGET } from "../mpl-posta-points";

/*
  THE MPL POINTS FROM THE MAGYAR POSTA (card 0588e52b; acrobot 71135). The fake answers in the MPL API v2 spec's shape (MPLAPI_openapi
  .yaml, OAuth2_openapi.yaml): not measured against the Posta yet, there are no keys. WHAT TURNS THIS RED: a host taken from the
  configuration, or the live host reached by an unset environment; the token not asked with Basic client credentials and the form
  grant, or asked again while it holds; an expired token not renewed once on a 401; a call without the customer code or a fresh
  request id; the Postapont not asking post offices and partner sites, or the locker option offered a post office; a field outside
  the whitelist kept; a point the Posta flags with an error offered; a postcode prefix sent to the Posta; a city search not narrowed
  by the rest of the words; an order's point taken without asking the Posta for its postcode, or with a wrong postcode or id.
*/
const CONFIG = { host: "https://posta.test", clientId: "cid", clientSecret: "secret", accountingCode: "VEVO123" };

type Call = { url: string; headers: Record<string, string>; body: string; redirect?: string };

const place = (id: string | number, type: string, extra: Record<string, unknown> = {}) => ({
  deliveryplacesQueryResult: {
    id,
    deliveryplace: `Pont ${id}`,
    postCode: "1062",
    postCodeOnLabel: "1062",
    city: "Budapest",
    address: "Teréz krt. 51.",
    geocodeLat: "47.5",
    geocodeLong: 19.06,
    errors: [],
    ...extra,
  },
  servicePointType: [type],
  internalCode: "kept-out",
});

/** A Posta that answers the token and then the delivery places (`places(body)`), recording every call. */
const posta = (
  places: (body: Record<string, unknown>) => unknown[] | { status: number },
  { calls = [] as Call[], tokenSeconds = 1799, now = () => 0 } = {},
) => {
  let issued = 0;
  const service = new MplPostaPointsService({
    config: () => CONFIG,
    now,
    fetcher: async (url, init) => {
      calls.push({ url, headers: init.headers, body: init.body, redirect: init.redirect });
      if (url.endsWith("/oauth2/token")) {
        issued++;
        return { ok: true, status: 200, json: async () => ({ access_token: `tok${issued}`, expires_in: String(tokenSeconds) }) };
      }
      const answer = places(JSON.parse(init.body));
      if (!Array.isArray(answer)) return { ok: false, status: answer.status, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => answer };
    },
  });
  return { service, calls };
};

describe("mplApiConfig", () => {
  it("names one of two fixed hosts, and nothing without every value", () => {
    const full = { MPL_API_ENV: "sandbox", MPL_API_CLIENT_ID: "cid", MPL_API_CLIENT_SECRET: "s", MPL_ACCOUNTING_CODE: "V" };
    expect(mplApiConfig(full as never)).toEqual({ host: MPL_API_HOSTS.sandbox, clientId: "cid", clientSecret: "s", accountingCode: "V" });
    expect(mplApiConfig({ ...full, MPL_API_ENV: "production" } as never)?.host).toBe("https://core.api.posta.hu");
    expect(MPL_API_HOSTS.sandbox).toBe("https://sandbox.api.posta.hu");
    // no default environment: the live host is never reached by an unset or unknown value, nor by a URL
    expect(mplApiConfig({ ...full, MPL_API_ENV: "" } as never)).toBeNull();
    expect(mplApiConfig({ ...full, MPL_API_ENV: "https://evil.example" } as never)).toBeNull();
    for (const key of ["MPL_API_CLIENT_ID", "MPL_API_CLIENT_SECRET", "MPL_ACCOUNTING_CODE"])
      expect(mplApiConfig({ ...full, [key]: " " } as never)).toBeNull();
  });
});

describe("MplPostaPointsService", () => {
  it("is not configured without keys, and asks the Posta nothing", async () => {
    const calls: string[] = [];
    const service = new MplPostaPointsService({
      config: () => null,
      fetcher: async (url) => (calls.push(url), { ok: true, status: 200, json: async () => [] }),
    });
    expect(await service.searchPickupPoints({ query: "1062", kind: "postapont" })).toEqual({ available: false, reason: "not_configured" });
    expect(await service.resolvePickupPoint({ id: "1", kind: "postapont", zip: "1062" })).toBe("unavailable");
    expect(calls).toEqual([]);
  });

  it("asks a token with Basic client credentials and the form grant, then the places with the customer code and a fresh request id", async () => {
    const { service, calls } = posta(() => [place(501, "PM"), place(601, "PP")]);
    await service.searchPickupPoints({ query: "1062", kind: "postapont" });
    await service.searchPickupPoints({ query: "1063", kind: "postapont" });
    const [token, first, second] = calls;
    expect(token.url).toBe("https://posta.test/oauth2/token");
    expect(token.headers.Authorization).toBe(`Basic ${Buffer.from("cid:secret").toString("base64")}`);
    expect(token.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(token.body).toBe("grant_type=client_credentials");
    expect(first.url).toBe("https://posta.test/v2/mplapi/deliveryplace");
    expect(first.headers.Authorization).toBe("Bearer tok1");
    expect(first.headers["X-Accounting-Code"]).toBe("VEVO123");
    expect(first.headers["X-Request-Id"]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(second.headers["X-Request-Id"]).not.toBe(first.headers["X-Request-Id"]);
    // one token for both searches: it holds
    expect(calls.filter((c) => c.url.endsWith("/oauth2/token"))).toHaveLength(1);
    // a Postapont is a post office or a partner site
    expect(JSON.parse(first.body)).toEqual({ deliveryplacesQuery: { postCode: "1062" }, servicePointType: ["PM", "PP"] });
  });

  // barracuda, #978: the Basic secret must not follow a redirect, and a slow Posta must not hold the customer's checkout
  it("follows no redirect on any call", async () => {
    const { service, calls } = posta(() => [place(1, "PM")]);
    await service.searchPickupPoints({ query: "1062", kind: "postapont" });
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.redirect === "error")).toBe(true);
  });

  it("gives up on a Posta that does not answer: unavailable, not a hung checkout", async () => {
    // truly hanging: it settles only if the caller gave it an abort signal, so a missing time limit hangs this test (and fails it)
    const hanging = (url: string, init: { signal?: AbortSignal }) =>
      new Promise<never>((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    const tokenHangs = new MplPostaPointsService({ config: () => CONFIG, timeoutMs: 20, fetcher: hanging as never });
    expect(await tokenHangs.searchPickupPoints({ query: "1062", kind: "postapont" })).toEqual({
      available: false,
      reason: "service_unavailable",
    });
    const placesHang = new MplPostaPointsService({
      config: () => CONFIG,
      timeoutMs: 20,
      fetcher: (async (url: string, init: { signal: AbortSignal }) =>
        url.endsWith("/oauth2/token")
          ? { ok: true, status: 200, json: async () => ({ access_token: "t", expires_in: 1799 }) }
          : hanging(url, init)) as never,
    });
    expect(await placesHang.resolvePickupPoint({ id: "1", kind: "postapont", zip: "1062" })).toBe("unavailable");
  }, 2_000);

  it("renews the token shortly before its expires_in, and once on a 401", async () => {
    let now = 0;
    let rejectOnce = true;
    const { service, calls } = posta(
      () => {
        if (rejectOnce && calls.filter((c) => c.url.endsWith("/oauth2/token")).length === 2) {
          rejectOnce = false;
          return { status: 401 };
        }
        return [place(902, "CS")];
      },
      { now: () => now, tokenSeconds: 1799 },
    );
    await service.searchPickupPoints({ query: "1117", kind: "locker" });
    now = (1799 - 61) * 1000;
    await service.searchPickupPoints({ query: "1118", kind: "locker" });
    expect(calls.filter((c) => c.url.endsWith("/oauth2/token"))).toHaveLength(1);
    now = (1799 - 59) * 1000;
    // the second token gets a 401: dropped, a third one asked, the call made again, and the answer used
    const answer = await service.searchPickupPoints({ query: "1119", kind: "locker" });
    expect(calls.filter((c) => c.url.endsWith("/oauth2/token"))).toHaveLength(3);
    expect(answer.available && answer.pickup_points.map((p) => p.id)).toEqual(["902"]);
  });

  it("takes only the whitelisted fields, of a type the kind allows, and never a point flagged with an error", async () => {
    const { service } = posta(() => [
      place(501, "PM"),
      place("601", "PP"),
      place(902, "CS"),
      place(503, "PM", { errors: [{ code: "X" }] }),
      place(504, "PM", { address: "" }),
      { deliveryplacesQueryResult: [{ ...place(505, "PM").deliveryplacesQueryResult }], servicePointType: ["PM"] },
    ]);
    const answer = await service.searchPickupPoints({ query: "1062", kind: "postapont" });
    expect(answer.available && answer.pickup_points.map((p) => [p.id, p.service_point_type])).toEqual([
      ["501", "PM"],
      ["505", "PM"],
      ["601", "PP"],
    ]);
    expect(answer.available && answer.pickup_points[0]).toEqual({
      id: "501",
      kind: "postapont",
      service_point_type: "PM",
      name: "Pont 501",
      zip: "1062",
      city: "Budapest",
      address: "Teréz krt. 51.",
      lat: 47.5,
      lng: 19.06,
    });
    const locker = await service.searchPickupPoints({ query: "1062", kind: "locker" });
    expect(locker.available && locker.pickup_points.map((p) => p.id)).toEqual(["902"]);
  });

  it("four digits are a postcode, fewer find nothing without asking, words are a city narrowed by the rest", async () => {
    const bodies: Record<string, unknown>[] = [];
    const { service, calls } = posta((body) => {
      bodies.push(body);
      const query = body.deliveryplacesQuery as Record<string, string>;
      // case-blind here; whether the Posta is too is not measured (the first sandbox call decides)
      return query.city?.toLowerCase() === "budapest"
        ? [place(1, "PM", { deliveryplace: "Budapest 62 posta" }), place(2, "PP", { deliveryplace: "MOL Váci út" })]
        : [];
    });
    expect(await service.searchPickupPoints({ query: "106", kind: "postapont" })).toEqual({ available: true, pickup_points: [], count: 0 });
    expect(calls).toHaveLength(0);
    const city = await service.searchPickupPoints({ query: "budapest váci", kind: "postapont" });
    // the whole text is no city: its first word is, and the rest narrows the list
    expect(bodies.map((b) => (b.deliveryplacesQuery as Record<string, string>).city)).toEqual(["budapest váci", "budapest"]);
    expect(city.available && city.pickup_points.map((p) => p.id)).toEqual(["2"]);
  });

  it("a failed answer is unavailable, not an empty list", async () => {
    expect(await posta(() => ({ status: 503 })).service.searchPickupPoints({ query: "1062", kind: "postapont" })).toEqual({
      available: false,
      reason: "service_unavailable",
    });
    const odd = new MplPostaPointsService({
      config: () => CONFIG,
      fetcher: async (url) =>
        url.endsWith("/oauth2/token")
          ? { ok: true, status: 200, json: async () => ({ access_token: "t", expires_in: 1799 }) }
          : { ok: true, status: 200, json: async () => ({ places: [] }) },
    });
    expect(await odd.searchPickupPoints({ query: "1062", kind: "postapont" })).toEqual({ available: false, reason: "service_unavailable" });
    const noToken = new MplPostaPointsService({
      config: () => CONFIG,
      fetcher: async () => ({ ok: false, status: 401, json: async () => ({}) }),
    });
    expect(await noToken.searchPickupPoints({ query: "1062", kind: "postapont" })).toEqual({ available: false, reason: "service_unavailable" });
  });

  it("an order's point is asked again for its postcode: only an id the Posta lists there, of the kind, is taken", async () => {
    const { service, calls } = posta((body) =>
      (body.deliveryplacesQuery as Record<string, string>).postCode === "1062" ? [place(501, "PM"), place(902, "CS")] : [],
    );
    expect(await service.resolvePickupPoint({ id: "501", kind: "postapont", zip: "1062" })).toMatchObject({ id: "501", service_point_type: "PM" });
    // a locker is no Postapont, the wrong postcode finds nothing, and without a postcode the Posta is not asked
    expect(await service.resolvePickupPoint({ id: "902", kind: "postapont", zip: "1062" })).toBeNull();
    expect(await service.resolvePickupPoint({ id: "501", kind: "postapont", zip: "1063" })).toBeNull();
    const before = calls.length;
    expect(await service.resolvePickupPoint({ id: "501", kind: "postapont", zip: null })).toBeNull();
    expect(await service.resolvePickupPoint({ id: "501", kind: "postapont", zip: "10" })).toBeNull();
    expect(calls).toHaveLength(before);
    expect(await posta(() => ({ status: 500 })).service.resolvePickupPoint({ id: "1", kind: "locker", zip: "1062" })).toBe("unavailable");
  });

  it("keeps an answer ten minutes", async () => {
    let now = 0;
    const { service, calls } = posta(() => [place(1, "PM")], { now: () => now });
    await service.searchPickupPoints({ query: "1062", kind: "postapont" });
    await service.resolvePickupPoint({ id: "1", kind: "postapont", zip: "1062" });
    const places = () => calls.filter((c) => c.url.endsWith("/deliveryplace")).length;
    expect(places()).toBe(1);
    now = 10 * 60 * 1000 + 1;
    await service.searchPickupPoints({ query: "1062", kind: "postapont" });
    expect(places()).toBe(2);
  });
});

/*
  THE SEARCH'S SHARE OF THE POSTA (barracuda #978, before going live). MI PIROSÍT: a nyilvános keresés korlát nélkül hív új városra;
  a keret a gyorsítótárból válaszolt keresést is elutasítja; a keret nem nyílik újra az ablak után; a rendelés pont-ellenőrzése a
  keretbe számít, vagy egy kimerült keret mellett elutasít; egy nem városnak látszó szöveg Posta-hívást indít; a figyelmeztetés
  minden elutasított keresésnél, vagy egyszer sem jön.
*/
describe("MplPostaPointsService, the search budget", () => {
  const letters = (n: number) => {
    let out = ""
    do {
      out = String.fromCharCode(97 + (n % 26)) + out
      n = Math.floor(n / 26) - 1
    } while (n >= 0)
    return out
  }
  const placeCalls = (calls: Call[]) => calls.filter((c) => c.url.endsWith("/deliveryplace")).length

  it("at most the budget's new searches in the window; then busy, a cached one still answers, and the window reopens", async () => {
    let clock = 0
    const calls: Call[] = []
    const { service } = posta((body) => ((body.deliveryplacesQuery as { postCode?: string }).postCode ? [place(1, "PP")] : []), {
      calls,
      now: () => clock,
    })
    for (let i = 0; i < POSTA_SEARCH_BUDGET.max; i++) {
      expect(await service.searchPickupPoints({ query: `x${letters(i)}`, kind: "postapont" })).toMatchObject({ available: true })
    }
    expect(placeCalls(calls)).toBe(POSTA_SEARCH_BUDGET.max)
    expect(await service.searchPickupPoints({ query: "Ujvaros", kind: "postapont" })).toEqual({ available: false, reason: "busy" })
    expect(placeCalls(calls)).toBe(POSTA_SEARCH_BUDGET.max)
    expect(service.takeBudgetWarning()).toBe(true)
    expect(service.takeBudgetWarning()).toBe(false)
    // a search the cache holds is no Posta call, so the budget does not refuse it
    expect(await service.searchPickupPoints({ query: "xa", kind: "postapont" })).toMatchObject({ available: true })
    // the order's check is never counted, never refused
    expect(await service.resolvePickupPoint({ id: "1", kind: "postapont", zip: "1062" })).toMatchObject({ id: "1" })
    expect(placeCalls(calls)).toBe(POSTA_SEARCH_BUDGET.max + 1)
    clock += POSTA_SEARCH_BUDGET.windowMs + 1
    expect(await service.searchPickupPoints({ query: "Ujvaros", kind: "postapont" })).toMatchObject({ available: true })
    expect(service.takeBudgetWarning()).toBe(false)
  })

  it("only what looks like a city is asked: none for a code-like text, the first word for a city with a number", async () => {
    const calls: Call[] = []
    const { service } = posta(() => [], { calls })
    expect(await service.searchPickupPoints({ query: "x1y2", kind: "postapont" })).toEqual({ available: true, pickup_points: [], count: 0 })
    expect(await service.searchPickupPoints({ query: "a".repeat(41), kind: "postapont" })).toMatchObject({ available: true, count: 0 })
    expect(placeCalls(calls)).toBe(0)
    await service.searchPickupPoints({ query: "Budapest 13", kind: "postapont" })
    expect(calls.filter((c) => c.url.endsWith("/deliveryplace")).map((c) => JSON.parse(c.body).deliveryplacesQuery)).toEqual([
      { city: "Budapest" },
    ])
    await service.searchPickupPoints({ query: "Hódmezővásárhely", kind: "postapont" })
    expect(placeCalls(calls)).toBe(2)
  })
})
