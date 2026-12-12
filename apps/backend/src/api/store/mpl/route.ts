import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { mplHomeOptions, mplPointOptions } from "../../../workflows/utils/shipping-option-roles";

/**
 * GET /store/mpl
 *
 * Which shipping options are MPL (card 0588e52b), and which of them go to a Postapont or a parcel locker. The checkout needs this
 * BEFORE a click, as for GLS: a point option is refused without a point, so it opens the picker instead. Only the bound options
 * (an MPL option whose variable is unset is not listed).
 */
export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  res.json({ options: mplPointOptions(), home_options: mplHomeOptions() });
};
