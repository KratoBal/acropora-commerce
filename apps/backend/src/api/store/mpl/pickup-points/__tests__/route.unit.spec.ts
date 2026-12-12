import middlewares from "../../../../middlewares";
import { StoreGetMplPickupPointsParams } from "../validators";

const savedEnv = { ...process.env };
const savedFetch = global.fetch;
afterAll(() => {
  process.env = savedEnv;
  global.fetch = savedFetch;
});

const place = (id: number, name: string) => ({
  id,
  name,
  zip: "2100",
  city: "Gödöllő",
  address: "Fő tér 1.",
  delivery_available: 1,
});

// The routes build their service at import time, from fetch and the env (the Packli setting is read on each call).
const load = async ({ packli = true, fetchOk = true } = {}) => {
  jest.resetModules();
  process.env.ACROPORA_SO_MPL_HOME = "so_haz";
  process.env.ACROPORA_SO_MPL_POSTAPONT = "so_posta";
  process.env.ACROPORA_SO_MPL_LOCKER = "so_automata";
  if (packli) {
    process.env.PACKLI_API_TOKEN = "tok";
    process.env.PACKLI_MPL_SERVICE_IDS_POSTAPONT = "4,3";
    process.env.PACKLI_MPL_SERVICE_ID_LOCKER = "2";
  } else {
    delete process.env.PACKLI_API_TOKEN;
  }
  global.fetch = jest.fn(async (url: string) => {
    if (!fetchOk) throw new Error("net");
    // the measured shape (acrobot 71108): only `data`, the list ends at an empty page
    const params = new URL(url).searchParams;
    const service = params.get("provider_service_ids[]");
    const data =
      params.get("page") !== "1"
        ? []
        : service === "4"
          ? [place(501, "Gödöllő 1 posta")]
          : service === "3"
            ? [place(601, "Gödöllő MOL Postapont")]
            : [place(902, "Gödöllő automata")];
    return { ok: true, json: async () => ({ data }) };
  }) as never;
  return {
    search: (await import("../route")).GET,
    options: (await import("../../route")).GET,
  };
};

const call = async (GET: (req: never, res: never) => Promise<void>, validatedQuery: object = {}) => {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    json(b: unknown) { this.body = b; },
  };
  await GET({ validatedQuery } as never, res as never);
  return res;
};

/**
 * THE MPL ROUTES (card 0588e52b). What must fail: the checkout not learning which options need an MPL point and of which kind; the
 * kind taken from anything but the option; a search for an option that is not an MPL point one; no Packli account or a broken
 * list answering 200; the route left unvalidated.
 */
describe("GET /store/mpl and /store/mpl/pickup-points", () => {
  it("names the point options with their kind, and the home delivery", async () => {
    const { options } = await load();
    expect((await call(options)).body).toEqual({
      options: [
        { option_id: "so_posta", kind: "postapont" },
        { option_id: "so_automata", kind: "locker" },
      ],
      home_options: [{ option_id: "so_haz" }],
    });
  });

  it("the option decides the kind: the Postapont option finds Postaponts, the locker option lockers", async () => {
    const { search } = await load();
    const posta = await call(search, { q: "gödöllő", option_id: "so_posta", limit: 20 });
    // a Postapont is both services: the post office and the partner site
    expect((posta.body as { pickup_points: { id: string }[] }).pickup_points.map((p) => p.id).sort()).toEqual(["501", "601"]);
    const automata = await call(search, { q: "gödöllő", option_id: "so_automata", limit: 20 });
    expect((automata.body as { pickup_points: { id: string }[] }).pickup_points.map((p) => p.id)).toEqual(["902"]);
  });

  it("refuses an option that is not an MPL point one, the home delivery included", async () => {
    const { search } = await load();
    await expect(call(search, { q: "2100", option_id: "so_haz", limit: 20 })).rejects.toThrow("does not go to an MPL point");
    await expect(call(search, { q: "2100", option_id: "so_mas", limit: 20 })).rejects.toThrow("does not go to an MPL point");
  });

  it("without a Packli account, or with the list down, it is 503 with the reason", async () => {
    const none = await call((await load({ packli: false })).search, { q: "2100", option_id: "so_posta", limit: 20 });
    expect([none.statusCode, none.body]).toEqual([503, { available: false, reason: "not_configured" }]);
    const down = await call((await load({ fetchOk: false })).search, { q: "2100", option_id: "so_posta", limit: 20 });
    expect([down.statusCode, down.body]).toEqual([503, { available: false, reason: "service_unavailable" }]);
  });

  it("takes a search and an option only, within the limit", () => {
    expect(StoreGetMplPickupPointsParams.safeParse({ q: "x", option_id: "y" }).success).toBe(true);
    expect(StoreGetMplPickupPointsParams.safeParse({ option_id: "y" }).success).toBe(false);
    expect(StoreGetMplPickupPointsParams.safeParse({ q: "x" }).success).toBe(false);
    expect(StoreGetMplPickupPointsParams.safeParse({ q: "x", option_id: "y", limit: "51" }).success).toBe(false);
    expect(StoreGetMplPickupPointsParams.safeParse({ q: "x", option_id: "y", kind: "locker" }).success).toBe(false);
  });

  it("is validated on its route", () => {
    const route = middlewares.routes?.find(
      (r) => r.matcher === "/store/mpl/pickup-points" && (r as { methods?: string[] }).methods?.includes("GET"),
    );
    expect(route?.middlewares).toHaveLength(1);
  });
});
