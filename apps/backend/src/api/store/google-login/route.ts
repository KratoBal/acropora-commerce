import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { googleAuthState } from "../../../workflows/utils/google-login/config"

/**
 * GET /store/google-login: is Google sign-in switched on in this backend (its three keys are set). The storefront shows its button only when it is, so a shop without the keys looks exactly as before. Public, no data.
 */
export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  res.json({ enabled: googleAuthState() === "on" })
}
