import { wellFormedTaxCore } from "./tax-number";
import type { TaxLookupAnswer } from "./os-tax-lookup";

/**
 * THE LOOKUP AND ITS LIMITS (acrobot 75504: "korlátozva: percenként néhány hívás, cache, csak helyes formájú adószámra"). In order:
 *
 *   1. a malformed number (shape or check digit) is refused, and nothing is asked;
 *   2. the caller's limit (the signed-in customer's id; a guest has no key here: the storefront limits per visitor, as the newsletter and the guest order
 *      lookup do, because every guest arrives from the storefront server's address);
 *   3. the cache, by the eight-digit core: a company found stays a day, a number NAV does not know stays an hour, an `unknown`, `busy` or `unavailable`
 *      answer is never kept (they mend themselves);
 *   4. the OVERALL ceiling on the calls that go on to the OS: a shared refusal is a shared lockout, but this one only costs the buyers a convenience (the
 *      form is filled by hand), and it is what keeps the NAV quota and the technical user from a flood of invented numbers.
 */
export type Cache = {
  get(core: string, now: number): TaxLookupAnswer | undefined;
  set(core: string, answer: TaxLookupAnswer, now: number): void;
};

export const FOUND_TTL_MS = 24 * 60 * 60 * 1000;
export const NOT_FOUND_TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 5_000;

export const createCache = (): Cache => {
  const entries = new Map<string, { answer: TaxLookupAnswer; until: number }>();
  return {
    get(core, now) {
      const entry = entries.get(core);
      if (!entry) return undefined;
      if (entry.until <= now) {
        entries.delete(core);
        return undefined;
      }
      return entry.answer;
    },
    set(core, answer, now) {
      const ttl =
        answer.status === "found"
          ? FOUND_TTL_MS
          : answer.status === "not_found"
            ? NOT_FOUND_TTL_MS
            : 0;
      if (!ttl) return;
      if (entries.size >= MAX_ENTRIES) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.delete(core);
      entries.set(core, { answer, until: now + ttl });
    },
  };
};

export type TaxLookupDeps = {
  ask: (core: string) => Promise<TaxLookupAnswer>;
  callerLimit: { allow(key: string, now?: number): Promise<boolean> };
  overallLimit: { allow(key: string, now?: number): Promise<boolean> };
  cache: Cache;
  now?: () => number;
};

export type TaxLookupResult =
  { ok: true; answer: TaxLookupAnswer } | { ok: false; reason: "malformed" };

export const lookupTaxpayer =
  (deps: TaxLookupDeps) =>
  async (
    taxNumber: unknown,
    callerKey: string | null,
  ): Promise<TaxLookupResult> => {
    const core = wellFormedTaxCore(taxNumber);
    if (!core) return { ok: false, reason: "malformed" };
    const now = (deps.now ?? Date.now)();
    if (callerKey !== null && !(await deps.callerLimit.allow(callerKey, now)))
      return { ok: true, answer: { status: "busy" } };
    const kept = deps.cache.get(core, now);
    if (kept) return { ok: true, answer: kept };
    if (!(await deps.overallLimit.allow("all", now)))
      return { ok: true, answer: { status: "busy" } };
    const answer = await deps.ask(core);
    deps.cache.set(core, answer, now);
    return { ok: true, answer };
  };
