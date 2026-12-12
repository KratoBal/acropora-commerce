import {
  DEFAULT_PICKUP_POINT_SEARCH_LIMIT,
  searchPickupPoints,
} from "./pickup-point-search";

/**
 * THE MPL POINT DIRECTORY, THROUGH PACKLI (card 0588e52b; acrobot 71066-71069). Packli lists the points of a service at
 * `GET /v3/provider-places` (Packli API v3, docs.packli.hu, read through the quarantine reader on 2026-12-12): paged, filtered by
 * `provider_service_ids[]`, each with its id, name, address, GPS position and `delivery_available`. As with GLS, we read the list on the
 * server and build our own picker from it; the order keeps only what this copy says, the browser gives the id.
 *
 * NOTHING HERE IS MEASURED AGAINST PACKLI YET: there is no account and no token. Until there is, the directory is "not configured" and
 * the MPL point options are refused at the checkout (the home delivery needs no point). The two service ids (Postapont, parcel locker)
 * are the same configuration the OS client reads (PACKLI_MPL_SERVICE_ID_POSTAPONT, PACKLI_MPL_SERVICE_ID_LOCKER); nothing built in.
 *
 * THE ID IS PACKLI'S OWN place id (an integer, sent as `place_id` when the OS creates the parcel), kept as a string here.
 */
export const PACKLI_DEFAULT_API_URL = "https://app.packli.hu/api";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** Packli's page size; its maximum is not documented, so a modest one, and a hard stop on the page count. */
const PAGE_SIZE = 100;
const MAX_PAGES = 200;

export type MplPointKind = "postapont" | "locker";

export type MplPickupPoint = {
  id: string;
  kind: MplPointKind;
  name: string;
  zip: string;
  city: string;
  /** Street address, as Packli gives it. */
  address: string;
  lat: number | null;
  lng: number | null;
};

export type MplAvailability =
  | { available: true; pickup_points: MplPickupPoint[] }
  | { available: false; reason: "not_configured" | "service_unavailable" };

export type MplPickupPointSearch =
  | { available: true; pickup_points: MplPickupPoint[]; count: number }
  | { available: false; reason: "not_configured" | "service_unavailable" };

type PackliFetch = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export type MplDirectoryConfig = {
  baseUrl: string;
  token: string;
  services: Record<MplPointKind, number>;
};

const positiveInt = (value: string | undefined): number | null => {
  const text = value?.trim() ?? "";
  return /^[1-9]\d{0,9}$/.test(text) ? Number(text) : null;
};

/** The directory's setting from the environment; null when anything is missing. */
export const mplDirectoryConfig = (
  env: NodeJS.ProcessEnv = process.env,
): MplDirectoryConfig | null => {
  const token = env.PACKLI_API_TOKEN?.trim();
  const postapont = positiveInt(env.PACKLI_MPL_SERVICE_ID_POSTAPONT);
  const locker = positiveInt(env.PACKLI_MPL_SERVICE_ID_LOCKER);
  if (!token || !postapont || !locker) return null;
  return {
    baseUrl: (env.PACKLI_API_URL?.trim() || PACKLI_DEFAULT_API_URL).replace(/\/+$/, ""),
    token,
    services: { postapont, locker },
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const toNumber = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** A point we can offer: one that takes deliveries (`delivery_available` not false), with an id, a name and an address. */
const toPickupPoint = (value: unknown, kind: MplPointKind): MplPickupPoint | null => {
  if (!isRecord(value)) return null;
  const { id, name, zip, city, address, position_lat, position_lng, delivery_available } = value;
  if (
    (typeof id !== "number" && typeof id !== "string") ||
    typeof name !== "string" ||
    typeof zip !== "string" ||
    typeof city !== "string" ||
    typeof address !== "string" ||
    delivery_available === false
  ) {
    return null;
  }
  return {
    id: String(id),
    kind,
    name,
    zip,
    city,
    address,
    lat: toNumber(position_lat),
    lng: toNumber(position_lng),
  };
};

/** "1011 Budapest, Fő utca 1.": the address as shown and stored. */
export const mplPointAddress = (point: MplPickupPoint) => `${point.zip} ${point.city}, ${point.address}`;

export class MplPickupPointsService {
  private readonly fetcher: PackliFetch;
  private readonly now: () => number;
  private readonly config: () => MplDirectoryConfig | null;
  private cache: { expiresAt: number; pickupPoints: MplPickupPoint[] } | null = null;

  constructor({
    fetcher = fetch as unknown as PackliFetch,
    now = Date.now,
    config = () => mplDirectoryConfig(),
  }: { fetcher?: PackliFetch; now?: () => number; config?: () => MplDirectoryConfig | null } = {}) {
    this.fetcher = fetcher;
    this.now = now;
    this.config = config;
  }

  private async pointsOf(config: MplDirectoryConfig, kind: MplPointKind): Promise<MplPickupPoint[] | null> {
    const points: MplPickupPoint[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${config.baseUrl}/v3/provider-places?provider_service_ids[]=${config.services[kind]}&page=${page}&limit=${PAGE_SIZE}`;
      const response = await this.fetcher(url, {
        headers: { Accept: "application/json", Authorization: `Bearer ${config.token}` },
      });
      if (!response.ok) return null;
      const payload: unknown = await response.json();
      if (!isRecord(payload) || !Array.isArray(payload.data)) return null;
      for (const item of payload.data) {
        const point = toPickupPoint(item, kind);
        if (point) points.push(point);
      }
      const last = toNumber(payload.last_page);
      if (last === null || page >= last) break;
    }
    return points;
  }

  async getAvailability(): Promise<MplAvailability> {
    const config = this.config();
    if (!config) return { available: false, reason: "not_configured" };
    if (this.cache && this.cache.expiresAt > this.now()) {
      return { available: true, pickup_points: this.cache.pickupPoints };
    }
    try {
      const [postapont, locker] = await Promise.all([
        this.pointsOf(config, "postapont"),
        this.pointsOf(config, "locker"),
      ]);
      if (!postapont || !locker) return { available: false, reason: "service_unavailable" };
      const pickupPoints = [...postapont, ...locker];
      if (!pickupPoints.length) return { available: false, reason: "service_unavailable" };
      this.cache = { expiresAt: this.now() + CACHE_TTL_MS, pickupPoints };
      return { available: true, pickup_points: pickupPoints };
    } catch {
      return { available: false, reason: "service_unavailable" };
    }
  }

  async searchPickupPoints({
    query,
    kind,
    limit = DEFAULT_PICKUP_POINT_SEARCH_LIMIT,
  }: {
    query: string;
    kind: MplPointKind;
    limit?: number;
  }): Promise<MplPickupPointSearch> {
    const availability = await this.getAvailability();
    if (!availability.available) return availability;
    return {
      available: true,
      ...searchPickupPoints(
        availability.pickup_points.filter((point) => point.kind === kind),
        query,
        limit,
      ),
    };
  }

  /** The point of this kind with this id, from our copy; null when there is none (or the directory is down). */
  async findPickupPoint(id: string, kind: MplPointKind): Promise<MplPickupPoint | null> {
    const availability = await this.getAvailability();
    if (!availability.available) return null;
    return availability.pickup_points.find((point) => point.id === id && point.kind === kind) ?? null;
  }
}
