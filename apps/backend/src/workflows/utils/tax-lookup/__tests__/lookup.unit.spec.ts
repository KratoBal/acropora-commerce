import {
  createCache,
  FOUND_TTL_MS,
  lookupTaxpayer,
  NOT_FOUND_TTL_MS,
  type TaxLookupDeps,
} from "../lookup";
import type { TaxLookupAnswer } from "../os-tax-lookup";

const FOUND: TaxLookupAnswer = {
  status: "found",
  name: "Minta Kft.",
  address: { postal_code: "1111", city: "Budapest", line1: "Minta utca 7." },
};

const rig = (
  answer: TaxLookupAnswer = FOUND,
  limits: { caller?: boolean; overall?: boolean } = {},
) => {
  const asked: string[] = [];
  const callerKeys: string[] = [];
  let clock = 1_000;
  const deps: TaxLookupDeps = {
    ask: async (core) => (asked.push(core), answer),
    callerLimit: {
      allow: async (key) => (callerKeys.push(key), limits.caller !== false),
    },
    overallLimit: { allow: async () => limits.overall !== false },
    cache: createCache(),
    now: () => clock,
  };
  return {
    run: lookupTaxpayer(deps),
    asked,
    callerKeys,
    advance: (ms: number) => (clock += ms),
  };
};

/**
 * THE LOOKUP'S ORDER AND LIMITS (acrobot 75504). WHAT TURNS THIS RED: a malformed number reaching the OS (or counting against a limit); a guest being given
 * a caller key (every guest arrives from the storefront's address: one shared key would lock the whole shop); the cache missing (a second ask for one
 * company reaching the OS, so a flood of the same number costs NAV a call each); an `unavailable` or `unknown` answer kept (a hiccup would stick for a day);
 * a found company kept past its day, or a not_found past its hour; the overall ceiling not holding; the caller's limit not holding, or counting a malformed try.
 */
describe("lookupTaxpayer", () => {
  it("a malformed number is refused with nothing asked and no limit used", async () => {
    const r = rig();
    expect(await r.run("10773382", "customer:c1")).toEqual({
      ok: false,
      reason: "malformed",
    });
    expect(await r.run(undefined, null)).toEqual({
      ok: false,
      reason: "malformed",
    });
    expect(r.asked).toEqual([]);
    expect(r.callerKeys).toEqual([]);
  });

  it("a well-formed number asks the OS with the bare core, and a guest has no caller key", async () => {
    const r = rig();
    expect(await r.run("10773381-2-44", null)).toEqual({
      ok: true,
      answer: FOUND,
    });
    expect(r.asked).toEqual(["10773381"]);
    expect(r.callerKeys).toEqual([]);
    await r.run("10773381", "customer:c1");
    expect(r.callerKeys).toEqual(["customer:c1"]);
  });

  it("a found company is asked once a day: the second ask, whatever its dashes, comes from the cache; after the day it is asked again", async () => {
    const r = rig();
    await r.run("10773381", null);
    await r.run("10773381-2-44", null);
    expect(r.asked).toHaveLength(1);
    r.advance(FOUND_TTL_MS + 1);
    await r.run("10773381", null);
    expect(r.asked).toHaveLength(2);
  });

  it("a not_found is kept an hour, not a day", async () => {
    const r = rig({ status: "not_found" });
    await r.run("10773381", null);
    await r.run("10773381", null);
    expect(r.asked).toHaveLength(1);
    r.advance(NOT_FOUND_TTL_MS + 1);
    await r.run("10773381", null);
    expect(r.asked).toHaveLength(2);
  });

  it("unavailable, unknown and busy answers are never kept", async () => {
    for (const status of ["unavailable", "unknown", "busy"] as const) {
      const r = rig({ status });
      await r.run("10773381", null);
      await r.run("10773381", null);
      expect(r.asked).toHaveLength(2);
    }
  });

  it("the caller's limit holds the try back before the cache and the OS", async () => {
    const r = rig(FOUND, { caller: false });
    expect(await r.run("10773381", "customer:c1")).toEqual({
      ok: true,
      answer: { status: "busy" },
    });
    expect(r.asked).toEqual([]);
  });

  it("the overall ceiling holds back an uncached ask, but a cached company is still answered", async () => {
    const free = rig();
    await free.run("10773381", null);
    const closed = rig(FOUND, { overall: false });
    expect(await closed.run("10773381", null)).toEqual({
      ok: true,
      answer: { status: "busy" },
    });
    expect(closed.asked).toEqual([]);
    // a cache that already holds the company answers even when the ceiling is shut
    const deps: TaxLookupDeps = {
      ask: async () => FOUND,
      callerLimit: { allow: async () => true },
      overallLimit: { allow: async () => false },
      cache: createCache(),
      now: () => 1_000,
    };
    deps.cache.set("10773381", FOUND, 1_000);
    expect(await lookupTaxpayer(deps)("10773381", null)).toEqual({
      ok: true,
      answer: FOUND,
    });
  });
});
