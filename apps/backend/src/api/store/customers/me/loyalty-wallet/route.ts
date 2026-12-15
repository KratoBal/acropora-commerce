import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";

import {
  osWalletConfig,
  walletLinksOf,
} from "../../../../../workflows/utils/loyalty-wallet/os-wallet-links";

/**
 * GET /store/customers/me/loyalty-wallet
 *
 * The signed-in customer's loyalty card links for the phone (card cbbf69e9): `{ status: "card", apple, google }`, `{ status: "none" }` (the OS knows no
 * card for this customer) or `{ status: "unavailable" }` (the OS could not be asked). THE CUSTOMER IS THE SESSION'S, NEVER A REQUEST'S: the id sent to the OS is
 * `auth_context.actor_id`, and no query or body field is read (barracuda 73905: the OS token opens the links of ANY webshop customer, this route is the only
 * thing that decides whose). The answer is access to the customer's name and number for months, so it is `no-store` and nothing of it is logged.
 */
export const GET = async (
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) => {
  res.setHeader("Cache-Control", "no-store");
  // the session must be a CUSTOMER's: should the authentication layer ever let another actor through on this path, its id is no webshop customer (barracuda on #1080)
  const customerId =
    req.auth_context?.actor_type === "customer"
      ? req.auth_context.actor_id
      : undefined;
  if (!customerId) {
    res
      .status(401)
      .json({ type: "unauthorized", message: "Be kell jelentkezni." });
    return;
  }
  res.json(await walletLinksOf(customerId, osWalletConfig()));
};
