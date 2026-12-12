import { MplPickupPointsService, mplDirectoryConfig } from "../mpl-pickup-points";

/*
  THE MPL POINT DIRECTORY THROUGH PACKLI (card 0588e52b). The fake answers in the shape acrobot measured on the live account
  (2026-12-12, msg 71108): only `data`, no `last_page`, `delivery_available` 0 or 1, and fields we must not take over (credential keys
  of other carriers, a contact object). WHAT TURNS THIS RED: a service id or a token built in instead of read from the configuration; a
  malformed id list read as configured; the token not sent; the list ended on a short page (a server cap would cut it silently) or on a
  missing last_page; a page repeated forever read as a list; a list that never ends read as a whole one; a 0-flagged point offered;
  the Postapont's two services not both read, or a point not keeping its service; a field outside the whitelist kept; a failed page
  served as a short list; the list read again within a day.
*/
const CONFIG = { baseUrl: "https://packli.test/api", token: "tok", services: { postapont: [4, 3], locker: [2] } };
const place = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  provider_service_id: 0,
  name: `Pont ${id}`,
  zip: "1011",
  city: "Budapest",
  address: "Fő utca 1.",
  position_lat: 47.5,
  position_lng: 19.04,
  delivery_available: 1,
  pickup_available: 1,
  foxpost_api_key: null,
  foxpost_password: null,
  contact: { delivery_available: true, phone: "+36 1 000 0000" },
  ...extra,
});

describe("mplDirectoryConfig", () => {
  it("reads the token, the Postapont service list and the locker service from the environment, and nothing is built in", () => {
    expect(
      mplDirectoryConfig({
        PACKLI_API_TOKEN: " tok ",
        PACKLI_MPL_SERVICE_IDS_POSTAPONT: "4, 3",
        PACKLI_MPL_SERVICE_ID_LOCKER: "2",
        PACKLI_API_URL: "https://packli.test/api/",
      } as never),
    ).toEqual(CONFIG);
    expect(
      mplDirectoryConfig({ PACKLI_API_TOKEN: "tok", PACKLI_MPL_SERVICE_IDS_POSTAPONT: "4", PACKLI_MPL_SERVICE_ID_LOCKER: "2" } as never)
        ?.baseUrl,
    ).toBe("https://app.packli.hu/api");
  });

  it("anything missing, or any item that is not a positive whole number, is not configured", () => {
    const full = { PACKLI_API_TOKEN: "tok", PACKLI_MPL_SERVICE_IDS_POSTAPONT: "4,3", PACKLI_MPL_SERVICE_ID_LOCKER: "2" };
    expect(mplDirectoryConfig({ ...full, PACKLI_API_TOKEN: "  " } as never)).toBeNull();
    expect(mplDirectoryConfig({ ...full, PACKLI_MPL_SERVICE_IDS_POSTAPONT: "" } as never)).toBeNull();
    // a typo must not drop a service silently
    expect(mplDirectoryConfig({ ...full, PACKLI_MPL_SERVICE_IDS_POSTAPONT: "4,x" } as never)).toBeNull();
    expect(mplDirectoryConfig({ ...full, PACKLI_MPL_SERVICE_ID_LOCKER: "0" } as never)).toBeNull();
    expect(mplDirectoryConfig({ ...full, PACKLI_MPL_SERVICE_ID_LOCKER: "2,3" } as never)).toBeNull();
  });
});

describe("MplPickupPointsService", () => {
  /** pages per service id; a page past the last is empty, as an honest server answers */
  const serving = (pages: Record<string, unknown[][]>, calls: string[] = [], headers: Record<string, string>[] = []) =>
    new MplPickupPointsService({
      config: () => CONFIG,
      fetcher: async (url, init) => {
        calls.push(url);
        headers.push(init.headers);
        const params = new URL(url).searchParams;
        const list = pages[params.get("provider_service_ids[]")!] ?? [];
        return { ok: true, json: async () => ({ data: list[Number(params.get("page")) - 1] ?? [] }) };
      },
    });

  it("is not configured without an account, and asks Packli nothing", async () => {
    const calls: string[] = [];
    const service = new MplPickupPointsService({ config: () => null, fetcher: async (url) => (calls.push(url), { ok: true, json: async () => ({}) }) });
    expect(await service.getAvailability()).toEqual({ available: false, reason: "not_configured" });
    expect(calls).toEqual([]);
  });

  it("reads every page of every service to the empty one, with the token, a short page included, and keeps kind and service", async () => {
    const calls: string[] = [];
    const headers: Record<string, string>[] = [];
    // the post offices' first page is SHORT (one point): a server cap below our limit must not end the list
    const service = serving({ "4": [[place(1)], [place(2)]], "3": [[place(5)]], "2": [[place(9)]] }, calls, headers);
    const answer = await service.getAvailability();
    expect(answer.available && answer.pickup_points.map((p) => [p.id, p.kind, p.service_id])).toEqual([
      ["1", "postapont", 4],
      ["2", "postapont", 4],
      ["5", "postapont", 3],
      ["9", "locker", 2],
    ]);
    // the whitelist: nothing else of Packli's answer is kept
    expect(answer.available && answer.pickup_points[0]).toEqual({
      id: "1",
      kind: "postapont",
      service_id: 4,
      name: "Pont 1",
      zip: "1011",
      city: "Budapest",
      address: "Fő utca 1.",
      lat: 47.5,
      lng: 19.04,
    });
    expect(calls.filter((u) => u.includes("ids[]=4&")).sort()).toEqual([
      "https://packli.test/api/v3/provider-places?provider_service_ids[]=4&page=1&limit=100",
      "https://packli.test/api/v3/provider-places?provider_service_ids[]=4&page=2&limit=100",
      "https://packli.test/api/v3/provider-places?provider_service_ids[]=4&page=3&limit=100",
    ]);
    expect(headers.every((h) => h.Authorization === "Bearer tok")).toBe(true);
  });

  it("offers only a point flagged 1 (or true) for deliveries, with a name and an address", async () => {
    const answer = await serving({
      "4": [[
        place(1, { delivery_available: 0 }),
        place(2, { delivery_available: false }),
        place(3, { delivery_available: null }),
        place(4, { name: null }),
        place(5, { address: 7 }),
        place(6),
        place(7, { delivery_available: true }),
      ]],
      "3": [],
      "2": [[place(9)]],
    }).getAvailability();
    expect(answer.available && answer.pickup_points.map((p) => p.id)).toEqual(["6", "7", "9"]);
  });

  it("a server that repeats a page, or a list that never ends, is unavailable, not a list", async () => {
    let repeatCalls = 0;
    const repeating = new MplPickupPointsService({
      config: () => CONFIG,
      fetcher: async () => (repeatCalls++, { ok: true, json: async () => ({ data: [place(1)] }) }),
    });
    expect(await repeating.getAvailability()).toEqual({ available: false, reason: "service_unavailable" });
    // noticed on the second page of each of the three services, not after the 200-page stop
    expect(repeatCalls).toBe(6);
    let n = 0;
    const endless = new MplPickupPointsService({
      config: () => CONFIG,
      fetcher: async () => ({ ok: true, json: async () => ({ data: [place(++n)] }) }),
    });
    expect(await endless.getAvailability()).toEqual({ available: false, reason: "service_unavailable" });
  });

  it("a failed page of any service, or an unexpected answer, is unavailable, not a short list", async () => {
    const failing = new MplPickupPointsService({
      config: () => CONFIG,
      fetcher: async (url) =>
        url.includes("ids[]=3&") ? { ok: false, json: async () => ({}) } : { ok: true, json: async () => ({ data: [] }) },
    });
    expect(await failing.getAvailability()).toEqual({ available: false, reason: "service_unavailable" });
    const odd = new MplPickupPointsService({ config: () => CONFIG, fetcher: async () => ({ ok: true, json: async () => ({ items: [] }) }) });
    expect(await odd.getAvailability()).toEqual({ available: false, reason: "service_unavailable" });
    const thrown = new MplPickupPointsService({ config: () => CONFIG, fetcher: async () => Promise.reject(new Error("net")) });
    expect(await thrown.getAvailability()).toEqual({ available: false, reason: "service_unavailable" });
  });

  it("keeps the list for a day", async () => {
    const calls: string[] = [];
    let now = 0;
    const service = new MplPickupPointsService({
      config: () => CONFIG,
      now: () => now,
      fetcher: async (url) => {
        calls.push(url);
        return { ok: true, json: async () => ({ data: url.includes("page=1&") ? [place(1)] : [] }) };
      },
    });
    await service.getAvailability();
    const once = calls.length;
    now = 24 * 60 * 60 * 1000 - 1;
    await service.getAvailability();
    expect(calls).toHaveLength(once);
    now = 24 * 60 * 60 * 1000 + 1;
    await service.getAvailability();
    expect(calls).toHaveLength(2 * once);
  });

  it("searches and finds only among the points of the asked kind", async () => {
    const service = serving({ "4": [[place(1, { name: "Posta Batthyány" })]], "3": [], "2": [[place(2, { name: "Automata Batthyány" })]] });
    const search = await service.searchPickupPoints({ query: "batthyany", kind: "locker" });
    expect(search.available && search.pickup_points.map((p) => p.id)).toEqual(["2"]);
    expect(search.available && search.count).toBe(1);
    expect(await service.findPickupPoint("1", "locker")).toBeNull();
    expect(await service.findPickupPoint("1", "postapont")).toMatchObject({ id: "1", kind: "postapont", service_id: 4 });
  });
});
