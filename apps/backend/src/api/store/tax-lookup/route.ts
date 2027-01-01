import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import { whoIsAsking } from "../../who-is-asking";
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

export { whoIsAsking };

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
