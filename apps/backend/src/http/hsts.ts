import { ServerResponse } from "node:http"

/**
 * HSTS ON EVERY ANSWER OF THE COMMERCE BACKEND (K21 B4; barracuda's finding, acrobot 76620): the storefront sends it
 * (`biztonsagi-fejlecek.js`), the backend did not, on the test or the live one.
 *
 * WHY HERE AND NOT IN `api/middlewares.ts`: Medusa mounts our middlewares inside its API router, and loads the admin (`/app`) in
 * parallel with that router (`loaders/index.js`, `promiseAll`); the admin's own handler ends the answer, so when it is mounted first a
 * router middleware never sees `/app`. `/health` is registered after both. `instrumentation.ts`'s `register()` runs BEFORE the app is
 * built (`commands/start.js`), so a header added at `writeHead` reaches every answer of the process, whatever the mounting order:
 * `/app`, `/health`, `/store`, `/admin`, `/auth`, `/hooks` (the Stripe webhook).
 *
 * `preload` is NOT set: it can only be asked for after the live domain is final, and it cannot be taken back within a year (the same
 * rule as the storefront's). Over plain http a browser ignores the header, so the internal health checks are not affected.
 */
export const HSTS_VALUE = "max-age=31536000; includeSubDomains"

const INSTALLED = Symbol.for("acropora.hsts.installed")

/** Adds the header to every answer that does not already carry one. Installing twice does nothing more. */
export function installHsts(proto: typeof ServerResponse.prototype = ServerResponse.prototype): void {
  const marked = proto as unknown as Record<symbol, boolean>
  if (marked[INSTALLED]) return
  marked[INSTALLED] = true
  const writeHead = proto.writeHead
  proto.writeHead = function (this: ServerResponse, ...args: unknown[]) {
    if (!this.headersSent && !this.hasHeader("strict-transport-security")) this.setHeader("Strict-Transport-Security", HSTS_VALUE)
    return (writeHead as (...a: unknown[]) => ServerResponse).apply(this, args)
  } as typeof proto.writeHead
}
