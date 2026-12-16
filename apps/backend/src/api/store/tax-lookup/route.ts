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

/**
 * GET /store/tax-lookup?tax_number=: the company's name and address from its tax number, for the company-invoice forms (acrobot 75504). The storefront asks
 * this; the OS and NAV are behind it (`workflows/utils/tax-lookup/lookup.ts` has the order of the checks and why). A malformed number is a 400; every other
 * case is a 200 with a `status` (found, not_found, unknown, unavailable, busy): the form fills in only on `found`, and is otherwise exactly the hand-filled form.
 *
 * The signed-in customer's id is the caller key (ten tries a minute); the overall ceiling is sixty calls a minute that go on to the OS.
 */
const handler = lookupTaxpayer({
  ask: (core) => askOsForTaxpayer(core, osTaxLookupConfig()),
  callerLimit: createRateLimiter({
    name: "tax-lookup-per-customer",
    max: 10,
    windowMs: MINUTE,
  }),
  overallLimit: createRateLimiter({
    name: "tax-lookup-overall",
    max: 60,
    windowMs: MINUTE,
  }),
  cache: createCache(),
});

export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  const query = (req as unknown as { validatedQuery?: { tax_number?: string } })
    .validatedQuery;
  const customerId = req.auth_context?.actor_id;
  const result = await handler(
    query?.tax_number,
    customerId ? `customer:${customerId}` : null,
  );
  if (!result.ok) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Az adószám formája nem helyes.",
    );
  }
  res.json(result.answer);
};
