import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import { createRateLimiter } from "../newsletter-subscriptions/rate-limit";
import {
  askOsForTaxpayer,
  osTaxLookupConfig,
} from "../../../workflows/utils/tax-lookup/os-tax-lookup";
import {
  createCache,
  lookupTaxpayer,
} from "../../../workflows/utils/tax-lookup/lookup";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

/**
 * GET /store/tax-lookup?tax_number=: the company's name and address from its tax number, for the company-invoice forms (acrobot 75504). The storefront asks
 * this; the OS and NAV are behind it (`workflows/utils/tax-lookup/lookup.ts` has the order of the checks and why). A malformed number is a 400; every other
 * case is a 200 with a `status` (found, not_found, unknown, unavailable, busy): the form fills in only on `found`, and is otherwise exactly the hand-filled form.
 *
 * THE LIMITS (barracuda #1128): the CALLER ten a minute (the customer's id; a guest's forwarded visitor key, else the request's address), the SOURCE (the
 * request's own address) thirty a minute, the OVERALL sixty a minute and a DAILY five hundred on the calls that go on to the OS and so to NAV.
 */
export const TAX_LOOKUP_LIMITS = {
  caller: { max: 10, windowMs: MINUTE },
  source: { max: 30, windowMs: MINUTE },
  overall: { max: 60, windowMs: MINUTE },
  daily: { max: 500, windowMs: DAY },
} as const;

let lastDailyWarning = 0;
const warnDailyCeiling = () => {
  const now = Date.now();
  if (now - lastDailyWarning < 10 * MINUTE) return;
  lastDailyWarning = now;
  console.warn(
    `[tax-lookup] the daily ceiling of ${TAX_LOOKUP_LIMITS.daily.max} calls to the OS (and so to NAV) is reached; every uncached lookup answers "unavailable" until the window moves on`,
  );
};

const handler = lookupTaxpayer({
  ask: (core) => askOsForTaxpayer(core, osTaxLookupConfig()),
  callerLimit: createRateLimiter({
    name: "tax-lookup-per-caller",
    ...TAX_LOOKUP_LIMITS.caller,
  }),
  sourceLimit: createRateLimiter({
    name: "tax-lookup-per-source",
    ...TAX_LOOKUP_LIMITS.source,
  }),
  overallLimit: createRateLimiter({
    name: "tax-lookup-overall",
    ...TAX_LOOKUP_LIMITS.overall,
  }),
  dailyLimit: createRateLimiter({
    name: "tax-lookup-daily",
    ...TAX_LOOKUP_LIMITS.daily,
  }),
  onDailyCeiling: warnDailyCeiling,
  cache: createCache(),
});

const header = (
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
) => {
  const value = headers?.[name];
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" && one.trim() ? one.trim() : null;
};

/**
 * WHO IS ASKING. The source is the request's own address (Traefik's `x-real-ip`: the proxy overwrites it, the caller cannot set it). The caller is the signed-in
 * customer; for a guest the visitor key the storefront forwards (`x-acropora-visitor`, a hash of the visitor's address: the backend sees every storefront call
 * from the storefront server's address, so the address alone would be one caller for the whole shop), and without one the source itself. A direct caller can
 * invent a visitor key, but not its source, and the source and the daily ceiling hold it.
 */
export const whoIsAsking = (req: {
  auth_context?: { actor_id?: string };
  headers?: Record<string, string | string[] | undefined>;
}): { caller: string | null; source: string | null } => {
  const address = header(req.headers, "x-real-ip");
  const source = address ? `ip:${address}` : null;
  const customerId = req.auth_context?.actor_id;
  if (customerId) return { caller: `customer:${customerId}`, source };
  const visitor = header(req.headers, "x-acropora-visitor");
  if (visitor && /^[a-f0-9]{16,64}$/.test(visitor))
    return { caller: `visitor:${visitor}`, source };
  return { caller: source, source };
};

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const query = (req as unknown as { validatedQuery?: { tax_number?: string } })
    .validatedQuery;
  const result = await handler(
    query?.tax_number,
    whoIsAsking(req as Parameters<typeof whoIsAsking>[0]),
  );
  if (!result.ok) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Az adószám formája nem helyes.",
    );
  }
  res.json(result.answer);
};
