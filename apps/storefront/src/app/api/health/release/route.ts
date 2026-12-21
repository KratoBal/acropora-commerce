import { NextResponse } from "next/server"

import { merokodAzonositok } from "@lib/util/merokodok"
import { currentReleaseInfo } from "@lib/util/release-info"

/**
 * Which build is serving the storefront - the storefront half of the backend's
 * `/health/release`.
 *
 * FORCE-DYNAMIC IS THE WHOLE POINT, not a performance choice. A route handler
 * without it may be rendered once at `next build`, in the builder stage, where
 * neither variable exists - and the build-time answer would then be served
 * forever, looking exactly like "this image does not know its commit".
 *
 * Under `/api`, which the middleware's matcher skips (`src/middleware.ts`), so
 * no country-code redirect gets in the way of a plain `curl`.
 */
export const dynamic = "force-dynamic"

export function GET() {
  return NextResponse.json({
    status: "ok",
    release: currentReleaseInfo(),
    // Security Baseline B13: the server process's uid, readable from outside; 0 would mean it runs as root.
    process: {
      uid: typeof process.getuid === "function" ? process.getuid() : null,
    },
    merokodok: merokodokAllapota(),
  })
}

/**
 * WHICH METER IDS ARE SET (switchover plan T9 / K13, acrobot 77508): yes or no per tool, never the id itself. The SAME call the
 * layout makes (`merokodAzonositok(process.env)`), read at request time, so it says what a dynamically rendered page loads (an id of
 * the wrong shape counts as not set, exactly as there). NOT COVERED: the build-time side (a statically built page carries the value
 * the build saw; murena measured 2026-12-18 that both sides are needed) and the RUM rate, which only the build reads; the E2 env check
 * measures those from the Coolify names.
 */
function merokodokAllapota() {
  const azon = merokodAzonositok(process.env)
  return {
    ga4: azon.ga4 !== null,
    ads: azon.ads !== null,
    meta: azon.meta !== null,
  }
}
