import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";

import { activeLegalVersion } from "../../../workflows/utils/legal-active-version";
import { readLegalConfig } from "../../../workflows/utils/legal-documents";

/**
 * WHICH LEGAL VERSION THE CHECKOUT RECORDS, AND WHERE IT CAME FROM (acrobot 77796, 2026-12-22): the OS holds the active version, the shop asks it
 * (legal-active-version.ts) and falls back to today's id when it cannot. A fallback is a state worth seeing from outside, so this says which one is in force.
 * Same footing as `/health/release`: outside `/admin` and `/store`, so no auth; it names version ids and a reason in words, never a token or an address.
 *
 * `recorded_now` is the id a new acceptance would carry: the OS's when `source` is "os" or "os-stale", `fallback_version` when it is "fallback"; in test mode
 * or with the Fogyasztóbarát switch off the record does not use it at all (`record_uses_os: false`). The read is the cached one: a good answer is kept a minute and a FAILED read twenty seconds (legal-active-version.ts),
 * so at most one request goes to the OS in that time, and this endpoint cannot be used to make the shop call it (barracuda, #1200: the failed read used to be forgotten at once).
 */
export const GET = async (_req: MedusaRequest, res: MedusaResponse) => {
  const config = readLegalConfig();
  const fallback = config.hu ? `fogyasztobarat-${config.hu}` : null;
  const recordUsesOs =
    config.mode !== "test" && config.enabled && fallback !== null;
  if (!recordUsesOs || !fallback) {
    res.json({
      status: "ok",
      legal_version: {
        record_uses_os: false,
        mode: config.mode,
        fogyasztobarat_enabled: config.enabled,
      },
    });
    return;
  }
  const active = await activeLegalVersion(fallback);
  res.json({
    status: "ok",
    legal_version: {
      record_uses_os: true,
      recorded_now: active.version,
      source: active.source,
      fallback_version: fallback,
      os_complete: active.complete,
      os_locked: active.locked,
      read_at: active.readAt,
      problem: active.reason,
    },
  });
};
