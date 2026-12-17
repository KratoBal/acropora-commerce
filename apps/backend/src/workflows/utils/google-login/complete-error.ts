import { MedusaError } from "@medusajs/framework/utils"

import { GoogleLoginError } from "./complete"

/**
 * THE ANSWER OF A FAILED `POST /store/google-login/complete` (Balázs's real sign-in, 2026-12-16 17:38 UTC: the Google code exchange worked and this step failed;
 * the fleet cannot read the shop's log). The storefront shows the `code` in the sign-in's error address, so the cause is readable from the address alone.
 *
 *  - a rule's refusal (`GoogleLoginError`): NOT_ALLOWED with the rule's own code (`not_google`, `no_email`, `no_account`) and its sentence (a closed set, no personal data);
 *  - anything else: UNEXPECTED_STATE with a stable sentence and the GENERAL code `unexpected`; the real message and stack go to the log under the error's KIND (the
 *    class name in letters only: `typeerror`, `medusaerror`, ...), never to the answer.
 *
 *    The diagnostic code `unexpected_<kind>` (#1123) has done its job: it named the real cause of Balázs's failed sign-in (`no_email`, a rule's refusal, fixed in #1124).
 *    It is taken back (barracuda 75452, acrobot 75726) because a class name in an address is internal detail that a visitor can read and share, and the log keeps it.
 */
export function googleCompleteError(error: unknown): {
  answer: MedusaError
  /** set for the unexpected failures only: the caller logs the error under this kind */
  kind?: string
} {
  if (error instanceof GoogleLoginError) {
    return {
      answer: new MedusaError(MedusaError.Types.NOT_ALLOWED, error.message, error.code),
    }
  }
  const kind =
    (error instanceof Error ? error.name : "unknown")
      .toLowerCase()
      .replace(/[^a-z]/g, "")
      .slice(0, 40) || "unknown"
  return {
    answer: new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "The sign-in could not be completed.",
      "unexpected"
    ),
    kind,
  }
}
