import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import { MplPickupPointsService } from "../../../../services/mpl-pickup-points";
import { mplPointOptionOf } from "../../../../workflows/utils/shipping-option-roles";
import { StoreGetMplPickupPointsParamsType } from "./validators";

const mplPickupPoints = new MplPickupPointsService();

/**
 * GET /store/mpl/pickup-points?q=…&option_id=…&limit=…
 *
 * The MPL points an option may use (card 0588e52b): the Postapont option offers Postaponts, the parcel locker option lockers. The
 * option decides, not a flag from the browser. Searched as GLS's and Foxpost's (`pickup-point-search.ts`). Without a Packli account
 * the directory is not configured: 503 with the reason, and the checkout says the option cannot be used now.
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
  res.status(answer.available ? 200 : 503).json(answer);
};
