import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

import {
  confirmGoogleLink,
  GoogleLoginError,
} from "../../../../workflows/utils/google-login/complete";
import {
  googleLoginDeps,
  googleLoginSecret,
} from "../../../../workflows/utils/google-login/deps";
import { verifyLinkToken } from "../../../../workflows/utils/google-login/link-token";
import type { StorePostGoogleLoginConfirmType } from "../validators";

/**
 * POST /store/google-login/confirm: the link of the confirmation mail was opened. The TOKEN is the credential (it reached the address's mailbox); it names the Google identity, the account and the address, signed and expiring.
 * The tie, and with it the removal of the account's never-verified password identity, happen here and only here for a non-gmail address. A bad, expired or foreign token is 400, with no detail.
 */
export const POST = async (
  req: MedusaRequest<StorePostGoogleLoginConfirmType>,
  res: MedusaResponse,
) => {
  const payload = verifyLinkToken(
    req.validatedBody.token,
    googleLoginSecret(req.scope),
  );
  if (!payload) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The link is not valid or has expired.",
    );
  }
  try {
    res.json(
      await confirmGoogleLink(
        googleLoginDeps(req.scope),
        payload,
        req.validatedBody.locale ?? "hu",
      ),
    );
  } catch (error) {
    if (error instanceof GoogleLoginError) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The link is not valid or has expired.",
      );
    }
    throw error;
  }
};
