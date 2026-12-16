import {
  createCache,
  FOUND_TTL_MS,
  lookupTaxpayer,
  NOT_FOUND_TTL_MS,
  type TaxLookupDeps,
  type TaxLookupWho,
} from "../lookup";
import type { TaxLookupAnswer } from "../os-tax-lookup";
import { createRateLimiter } from "../../../../api/store/newsletter-subscriptions/rate-limit";

const FOUND: TaxLookupAnswer = {
  status: "found",
  name: "Minta Kft.",
  address: { postal_code: "1111", city: "Budapest", line1: "Minta utca 7." },
};
const GUEST: TaxLookupWho = { caller: "ip:198.51.100.1", source: "ip:198.51.100.1" };

const rig = (
  answer: TaxLookupAnswer = FOUND,
  limits: { caller?: boolean; source?: boolean; overall?: boolean; daily?: boolean } = {},
) => {
  const asked: string[] = [];
  const callerKeys: string[] = [];
  const sourceKeys: string[] = [];
  let ceilingWarnings = 0;
  let clock = 1_000;
  const deps: TaxLookupDeps = {
    ask: async (core) => (asked.push(core), answer),
    callerLimit: {
      allow: async (key) => (callerKeys.push(key), limits.caller !== false),
    },
    sourceLimit: {
      allow: async (key) => (sourceKeys.push(key), limits.source !== false),
    },
    overallLimit: { allow: async () => limits.overall !== false },
    dailyLimit: { allow: async () => limits.daily !== false },
    onDailyCeiling: () => void ceilingWarnings++,
    cache: createCache(),
    now: () => clock,
  };
  return {
    run: lookupTaxpayer(deps),
    asked,
    callerKeys,
    sourceKeys,
    warnings: () => ceilingWarnings,
    advance: (ms: number) => (clock += ms),
  };
};

/**
 * THE LOOKUP'S ORDER AND LIMITS (acrobot 75504, barracuda #1128). WHAT TURNS THIS RED: a malformed number reaching the OS (or counting against a limit); a
 * guest with no limit key (the gap the review found: a script calling the Store API directly would have only the overall ceiling); the source limit
 * missing (a direct caller inventing a new visitor key every time would pass); the cache missing (a second ask for one company reaching the OS); an
 * `unavailable` or `unknown` answer kept (a hiccup would stick for a day); a found company kept past its day, or a not_found past its hour; the overall or
 * the DAILY ceiling not holding (the NAV quota and the technical user are what is at stake), or the daily refusal calling itself `busy`.
 */
describe("lookupTaxpayer", () => {
  it("a malformed number is refused with nothing asked and no limit used", async () => {
    const r = rig();
    expect(await r.run("10773382", { caller: "customer:c1", source: "ip:1" })).toEqual({
      ok: false,
      reason: "malformed",
    });
    expect(await r.run(undefined, GUEST)).toEqual({ ok: false, reason: "malformed" });
    expect(r.asked).toEqual([]);
    expect(r.callerKeys).toEqual([]);
    expect(r.sourceKeys).toEqual([]);
  });

  it("a well-formed number asks the OS with the bare core; the caller and the source are both limited", async () => {
    const r = rig();
    expect(await r.run("10773381-2-44", GUEST)).toEqual({ ok: true, answer: FOUND });
    expect(r.asked).toEqual(["10773381"]);
    expect(r.callerKeys).toEqual(["ip:198.51.100.1"]);
    expect(r.sourceKeys).toEqual(["ip:198.51.100.1"]);
    await r.run("10773381", { caller: "customer:c1", source: "ip:2" });
    expect(r.callerKeys).toEqual(["ip:198.51.100.1", "customer:c1"]);
  });

  it("with no key at all (no proxy address, no customer) nothing is limited per caller, and the overall and daily ceilings still hold", async () => {
    const r = rig();
    await r.run("10773381", { caller: null, source: null });
    expect(r.callerKeys).toEqual([]);
    expect(r.sourceKeys).toEqual([]);
    const shut = rig(FOUND, { daily: false });
    expect(await shut.run("10773381", { caller: null, source: null })).toEqual({
      ok: true,
      answer: { status: "unavailable" },
    });
  });

  it("a found company is asked once a day: the second ask, whatever its dashes, comes from the cache; after the day it is asked again", async () => {
    const r = rig();
    await r.run("10773381", GUEST);
    await r.run("10773381-2-44", GUEST);
    expect(r.asked).toHaveLength(1);
    r.advance(FOUND_TTL_MS + 1);
    await r.run("10773381", GUEST);
    expect(r.asked).toHaveLength(2);
  });

  it("a not_found is kept an hour, not a day", async () => {
    const r = rig({ status: "not_found" });
    await r.run("10773381", GUEST);
    await r.run("10773381", GUEST);
    expect(r.asked).toHaveLength(1);
    r.advance(NOT_FOUND_TTL_MS + 1);
    await r.run("10773381", GUEST);
    expect(r.asked).toHaveLength(2);
  });

  it("unavailable, unknown and busy answers are never kept", async () => {
    for (const status of ["unavailable", "unknown", "busy"] as const) {
      const r = rig({ status });
      await r.run("10773381", GUEST);
      await r.run("10773381", GUEST);
      expect(r.asked).toHaveLength(2);
    }
  });

  it("the caller's limit and the source's limit each hold the try back before the cache and the OS", async () => {
    const byCaller = rig(FOUND, { caller: false });
    expect(await byCaller.run("10773381", GUEST)).toEqual({ ok: true, answer: { status: "busy" } });
    expect(byCaller.asked).toEqual([]);
    const bySource = rig(FOUND, { source: false });
    expect(await bySource.run("10773381", GUEST)).toEqual({ ok: true, answer: { status: "busy" } });
    expect(bySource.asked).toEqual([]);
  });

  it("the overall ceiling holds back an uncached ask, but a cached company is still answered", async () => {
    const closed = rig(FOUND, { overall: false });
    expect(await closed.run("10773381", GUEST)).toEqual({ ok: true, answer: { status: "busy" } });
    expect(closed.asked).toEqual([]);
    const deps: TaxLookupDeps = {
      ask: async () => FOUND,
      callerLimit: { allow: async () => true },
      sourceLimit: { allow: async () => true },
      overallLimit: { allow: async () => false },
      dailyLimit: { allow: async () => false },
      cache: createCache(),
      now: () => 1_000,
    };
    deps.cache.set("10773381", FOUND, 1_000);
    expect(await lookupTaxpayer(deps)("10773381", GUEST)).toEqual({ ok: true, answer: FOUND });
  });

  it("above the DAILY ceiling no call goes to the OS: the answer is unavailable (not busy), with a warning, and a cached company is still answered", async () => {
    const r = rig(FOUND, { daily: false });
    expect(await r.run("10773381", GUEST)).toEqual({ ok: true, answer: { status: "unavailable" } });
    expect(r.asked).toEqual([]);
    expect(r.warnings()).toBe(1);
  });
});

/**
 * The limits as the route builds them, with the real sliding-window limiter (the barracuda cases): two different guests count apart, one address stops at the
 * eleventh try, and the daily ceiling stops the calls to the OS.
 */
describe("the route's limits, with the real limiter", () => {
  const build = (callerMax = 10, dailyMax = 500) => {
    const asked: string[] = [];
    const deps: TaxLookupDeps = {
      ask: async (core) => (asked.push(core), { status: "unavailable" }),
      callerLimit: createRateLimiter({ max: callerMax, windowMs: 60_000 }),
      sourceLimit: createRateLimiter({ max: 1000, windowMs: 60_000 }),
      overallLimit: createRateLimiter({ max: 1000, windowMs: 60_000 }),
      dailyLimit: createRateLimiter({ max: dailyMax, windowMs: 86_400_000 }),
      cache: createCache(),
      now: () => 5_000,
    };
    return { run: lookupTaxpayer(deps), asked };
  };
  // distinct well-formed cores: seven digits and the check digit computed from them
  const valid = (n: string) => {
    const w = [9, 7, 3, 1, 9, 7, 3];
    const s = w.reduce((a, x, i) => a + x * Number(n[i]), 0);
    return (10 - (s % 10)) % 10 === Number(n[7]);
  };

  it("a guest address stops at the eleventh try; another address counts apart", async () => {
    const r = build();
    const cores = Array.from({ length: 12 }, (_, i) => {
      const base = String(1000000 + i * 7).padStart(7, "0");
      const w = [9, 7, 3, 1, 9, 7, 3];
      const s = w.reduce((a, x, k) => a + x * Number(base[k]), 0);
      return base + String((10 - (s % 10)) % 10);
    });
    expect(cores.every(valid)).toBe(true);
    const a = { caller: "ip:198.51.100.1", source: "ip:198.51.100.1" };
    const b = { caller: "ip:198.51.100.2", source: "ip:198.51.100.2" };
    const answers = [];
    for (let i = 0; i < 11; i++) answers.push((await r.run(cores[i], a)) as { ok: true; answer: { status: string } });
    expect(answers.slice(0, 10).every((x) => x.answer.status !== "busy")).toBe(true);
    expect(answers[10]!.answer.status).toBe("busy");
    const other = (await r.run(cores[11], b)) as { ok: true; answer: { status: string } };
    expect(other.answer.status).not.toBe("busy");
  });

  it("above the daily ceiling the OS is not called any more", async () => {
    const r = build(1000, 3);
    const cores = Array.from({ length: 5 }, (_, i) => {
      const base = String(2000000 + i * 13).padStart(7, "0");
      const w = [9, 7, 3, 1, 9, 7, 3];
      const s = w.reduce((a, x, k) => a + x * Number(base[k]), 0);
      return base + String((10 - (s % 10)) % 10);
    });
    for (const core of cores) await r.run(core, { caller: null, source: null });
    expect(r.asked).toHaveLength(3);
  });
});
