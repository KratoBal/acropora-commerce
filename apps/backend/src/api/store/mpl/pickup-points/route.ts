import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";

import { createMplPointDirectory } from "../../../../services/mpl-point-directory";
import { mplPointOptionOf } from "../../../../workflows/utils/shipping-option-roles";
import { StoreGetMplPickupPointsParamsType } from "./validators";

// the source the switch names (`MPL_POINT_SOURCE`): the Posta asked per search, or Packli's list
const mplPickupPoints = createMplPointDirectory();

/**
 * GET /store/mpl/pickup-points?q=…&option_id=…&limit=…
 *
 * The MPL points an option may use (card 0588e52b): the Postapont option offers Postaponts, the parcel locker option lockers. The
 * option decides, not a flag from the browser. Searched as GLS's and Foxpost's (`pickup-point-search.ts`), from the source
 * `MPL_POINT_SOURCE` names (the Posta, or Packli). Without its keys the source is not configured: 503 with the reason, and the
 * checkout says the option cannot be used now.
 */
export const GET = async (
  req: MedusaRequest<unknown, StoreGetMplPickupPointsParamsType>,
  res: MedusaResponse,
) => {
  const { q, option_id, limit } = req.validatedQuery as StoreGetMplPickupPointsParamsType;
  const option = mplPointOptionOf(option_id);

  if (!option) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "This shipping option does not go to an MPL point",
    );
  }

  const answer = await mplPickupPoints.searchPickupPoints({ query: q, kind: option.kind, limit });
  // the search budget ran out (a flood of new searches): one line per window, not one per refused search
  if (!answer.available && answer.reason === "busy" && mplPickupPoints.takeBudgetWarning?.())
    req.scope
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn("MPL point search: the Posta search budget is spent for this window; new searches answer busy");
  // a spent budget is 429, so the storefront can tell the customer to try again later, not that loading failed
  res.status(answer.available ? 200 : answer.reason === "busy" ? 429 : 503).json(answer);
};
