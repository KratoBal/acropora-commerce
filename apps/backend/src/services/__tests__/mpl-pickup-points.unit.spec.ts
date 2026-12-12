import { MplPickupPointsService, mplDirectoryConfig } from "../mpl-pickup-points";

/*
  THE MPL POINT DIRECTORY THROUGH PACKLI (card 0588e52b). Nothing here is measured against Packli yet (no account): these pin what we
  read from the documented answer. WHAT TURNS THIS RED: a service id or a token built in instead of read from the configuration; a
  missing one read as configured; the token not sent; the pages after the first not read, or read forever; a point that takes no
  deliveries offered; the Postapont and the locker lists mixed; a failed page served as a short list; the list read again within a day.
*/
const CONFIG = { baseUrl: "https://packli.test/api", token: "tok", services: { postapont: 11, locker: 12 } };
const place = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Pont ${id}`,
  zip: "1011",
  city: "Budapest",
  address: "Fő utca 1.",
  position_lat: "47.5",
  position_lng: "19.04",
  delivery_available: true,
  ...extra,
});

describe("mplDirectoryConfig", () => {
  it("reads the token and both service ids from the environment, and nothing is built in", () => {
    expect(
      mplDirectoryConfig({
        PACKLI_API_TOKEN: " tok ",
        PACKLI_MPL_SERVICE_ID_POSTAPONT: "11",
        PACKLI_MPL_SERVICE_ID_LOCKER: "12",
        PACKLI_API_URL: "https://packli.test/api/",
      } as never),
    ).toEqual(CONFIG);
    expect(
      mplDirectoryConfig({ PACKLI_API_TOKEN: "tok", PACKLI_MPL_SERVICE_ID_POSTAPONT: "11", PACKLI_MPL_SERVICE_ID_LOCKER: "12" } as never)
        ?.baseUrl,
    ).toBe("https://app.packli.hu/api");
  });

  it("anything missing or not a positive whole number is not configured", () => {
    const full = { PACKLI_API_TOKEN: "tok", PACKLI_MPL_SERVICE_ID_POSTAPONT: "11", PACKLI_MPL_SERVICE_ID_LOCKER: "12" };
    expect(mplDirectoryConfig({ ...full, PACKLI_API_TOKEN: "  " } as never)).toBeNull();
    expect(mplDirectoryConfig({ ...full, PACKLI_MPL_SERVICE_ID_POSTAPONT: "" } as never)).toBeNull();
    expect(mplDirectoryConfig({ ...full, PACKLI_MPL_SERVICE_ID_LOCKER: "0" } as never)).toBeNull();
    expect(mplDirectoryConfig({ ...full, PACKLI_MPL_SERVICE_ID_LOCKER: "1.5" } as never)).toBeNull();
  });
});

describe("MplPickupPointsService", () => {
  const serving = (pages: Record<string, unknown[][]>, calls: string[] = [], headers: Record<string, string>[] = []) =>
    new MplPickupPointsService({
      config: () => CONFIG,
      fetcher: async (url, init) => {
        calls.push(url);
        headers.push(init.headers);
        const params = new URL(url).searchParams;
        const list = pages[params.get("provider_service_ids[]")!] ?? [[]];
        const page = Number(params.get("page"));
        return { ok: true, json: async () => ({ data: list[page - 1] ?? [], last_page: list.length }) };
      },
    });

  it("is not configured without an account, and asks Packli nothing", async () => {
    const calls: string[] = [];
    const service = new MplPickupPointsService({ config: () => null, fetcher: async (url) => (calls.push(url), { ok: true, json: async () => ({}) }) });
    expect(await service.getAvailability()).toEqual({ available: false, reason: "not_configured" });
    expect(calls).toEqual([]);
  });

  it("reads every page of both services with the token, and keeps each point's kind", async () => {
    const calls: string[] = [];
    const headers: Record<string, string>[] = [];
    const service = serving({ "11": [[place(1)], [place(2)]], "12": [[place(3)]] }, calls, headers);
    const answer = await service.getAvailability();
    expect(answer.available && answer.pickup_points.map((p) => [p.id, p.kind])).toEqual([
      ["1", "postapont"],
      ["2", "postapont"],
      ["3", "locker"],
    ]);
    expect(answer.available && answer.pickup_points[0]).toEqual({
      id: "1",
      kind: "postapont",
      name: "Pont 1",
      zip: "1011",
      city: "Budapest",
      address: "Fő utca 1.",
      lat: 47.5,
      lng: 19.04,
    });
    expect(calls.sort()).toEqual([
      "https://packli.test/api/v3/provider-places?provider_service_ids[]=11&page=1&limit=100",
      "https://packli.test/api/v3/provider-places?provider_service_ids[]=11&page=2&limit=100",
      "https://packli.test/api/v3/provider-places?provider_service_ids[]=12&page=1&limit=100",
    ]);
    expect(headers.every((h) => h.Authorization === "Bearer tok")).toBe(true);
  });

  it("leaves out a point that takes no deliveries, or one without a name or an address", async () => {
    const answer = await serving({
      "11": [[place(1, { delivery_available: false }), place(2, { name: null }), place(3, { address: 7 }), place(4)]],
      "12": [[]],
    }).getAvailability();
    expect(answer.available && answer.pickup_points.map((p) => p.id)).toEqual(["4"]);
  });

  it("a failed page or an unexpected answer is unavailable, not a short list", async () => {
    let n = 0;
    const failing = new MplPickupPointsService({
      config: () => CONFIG,
      fetcher: async () => (n++ === 0 ? { ok: true, json: async () => ({ data: [place(1)], last_page: 2 }) } : { ok: false, json: async () => ({}) }),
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
      fetcher: async (url) => (calls.push(url), { ok: true, json: async () => ({ data: [place(1)], last_page: 1 }) }),
    });
    await service.getAvailability();
    now = 24 * 60 * 60 * 1000 - 1;
    await service.getAvailability();
    expect(calls).toHaveLength(2);
    now = 24 * 60 * 60 * 1000 + 1;
    await service.getAvailability();
    expect(calls).toHaveLength(4);
  });

  it("searches and finds only among the points of the asked kind", async () => {
    const service = serving({ "11": [[place(1, { name: "Posta Batthyány" })]], "12": [[place(2, { name: "Automata Batthyány" })]] });
    const search = await service.searchPickupPoints({ query: "batthyany", kind: "locker" });
    expect(search.available && search.pickup_points.map((p) => p.id)).toEqual(["2"]);
    expect(search.available && search.count).toBe(1);
    expect(await service.findPickupPoint("1", "locker")).toBeNull();
    expect(await service.findPickupPoint("1", "postapont")).toMatchObject({ id: "1", kind: "postapont" });
  });
});
