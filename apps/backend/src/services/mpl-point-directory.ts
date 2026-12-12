import { MplPickupPoint, MplPickupPointSearch, MplPickupPointsService, MplPointKind } from "./mpl-pickup-points";
import { MplPostaPointsService } from "./mpl-posta-points";

/**
 * WHERE THE MPL POINTS COME FROM (card 0588e52b; acrobot 71135: the Packli code stays, a switch decides). `MPL_POINT_SOURCE`:
 * `posta` asks the Magyar Posta's own MPL API (`mpl-posta-points.ts`), anything else (unset included) keeps the Packli directory, so
 * a shop that already runs on Packli does not change silently when this is deployed.
 */
export type MplPointDirectory = {
  searchPickupPoints(input: { query: string; kind: MplPointKind; limit?: number }): Promise<MplPickupPointSearch>;
  /** The order's point, as the source lists it now; null when it does not; "unavailable" when the source cannot be asked. */
  resolvePickupPoint(input: { id: string; kind: MplPointKind; zip?: string | null }): Promise<MplPickupPoint | null | "unavailable">;
  /** The Posta source's once-per-window signal that its search budget ran out; Packli's list has none. */
  takeBudgetWarning?(): boolean;
};

export type MplPointSource = "posta" | "packli";

export const mplPointSourceOf = (env: NodeJS.ProcessEnv = process.env): MplPointSource =>
  env.MPL_POINT_SOURCE?.trim() === "posta" ? "posta" : "packli";

/** A new directory of the configured source; the callers keep one instance each (its cache lives in it). */
export const createMplPointDirectory = (env: NodeJS.ProcessEnv = process.env): MplPointDirectory =>
  mplPointSourceOf(env) === "posta" ? new MplPostaPointsService() : new MplPickupPointsService();
