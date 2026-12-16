import { z } from "@medusajs/framework/zod";

/** The tax number comes as typed (dashes, spaces); its shape and check digit are the lookup's to judge, so a mistyped one is a normal `malformed` answer, not a validator error. */
export const StoreGetTaxLookupParams = z
  .object({
    tax_number: z.string().max(40),
  })
  .strict();
