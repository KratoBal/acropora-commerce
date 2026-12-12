import {
  DEFAULT_PICKUP_POINT_SEARCH_LIMIT,
  searchPickupPoints,
} from "./pickup-point-search";

/**
 * THE MPL POINT DIRECTORY, THROUGH PACKLI (card 0588e52b; acrobot 71066-71069). Packli lists the points of a service at
 * `GET /v3/provider-places` (Packli API v3), filtered by `provider_service_ids[]`. THE ANSWER AS MEASURED on the live account (acrobot,
 * 2026-12-12, msg 71108): the envelope is ONLY `data` (no `last_page`, no total), and a point's `delivery_available` is 0 or 1, not a
 * boolean. The point carries far more than we need (contact, provider, service objects, empty credential keys of other carriers): we
 * take a whitelist of fields and never log or keep the raw answer. As with GLS, we build our own picker from this copy; the order
 * keeps only what it says, the browser gives the id.
 *
 * THE SERVICES (measured by acrobot on the live account, 2026-12-12, msg 71105): MPL's parcel locker is service 2; a Postapont is TWO
 * services, the partner sites (3) and the post offices (4). So the Postapont kind reads a LIST of service ids
 * (PACKLI_MPL_SERVICE_IDS_POSTAPONT, e.g. "4,3"), and every point keeps the service it came from: the OS must create the parcel with
 * that point's service, not one shared id. Nothing is built in; without a token or the ids the directory is "not configured", and the
 * MPL point options are refused at the checkout (the home delivery needs no point).
 *
 * THE ID IS PACKLI'S OWN place id (an integer, sent as `place_id` when the OS creates the parcel), kept as a string here.
 */
export const PACKLI_DEFAULT_API_URL = "https://app.packli.hu/api";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/**
 * Packli's page size. Its maximum is neither documented nor measured, so a short page is NOT taken as the last one (a server cap below
 * this would end the list early, silently): the list ends at an EMPTY page. A page repeating the previous one, or a list that has not
 * ended within the hard stop, is an unavailable directory, not a short one.
 */
const PAGE_SIZE = 100;
const MAX_PAGES = 200;

export type MplPointKind = "postapont" | "locker";

/** The Posta's own point types (MPL API `servicePointType`): PM post office, PP Postapont partner, CS parcel locker. */
export type MplServicePointType = "PM" | "PP" | "CS";

export type MplPickupPoint = {
  id: string;
  kind: MplPointKind;
  /** Packli only: the Packli service the point belongs to (post office, partner site, locker); the parcel is created with it. */
  service_id?: number;
  /** Posta only: the point's type at the Posta, the parcel's delivery mode (`mpl-posta-points.ts`). */
  service_point_type?: MplServicePointType;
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
  // `busy`: the Posta source's search budget is spent for the window (`POSTA_SEARCH_BUDGET`)
  | { available: false; reason: "not_configured" | "service_unavailable" | "busy" };

type PackliFetch = (
  url: string,
  init: { headers: Record<string, string> },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export type MplDirectoryConfig = {
  baseUrl: string;
  token: string;
  services: Record<MplPointKind, number[]>;
};

const positiveInt = (value: string | undefined): number | null => {
  const text = value?.trim() ?? "";
  return /^[1-9]\d{0,9}$/.test(text) ? Number(text) : null;
};

/** "4,3" -> [4, 3]; null when empty or when any item is not a positive whole number (a typo must not drop a service silently). */
const positiveInts = (value: string | undefined): number[] | null => {
  const items = (value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
  if (!items.length) return null;
  const ids = items.map((item) => positiveInt(item));
  return ids.every((id): id is number => id !== null) ? [...new Set(ids)] : null;
};

/** The directory's setting from the environment; null when anything is missing. */
export const mplDirectoryConfig = (
  env: NodeJS.ProcessEnv = process.env,
): MplDirectoryConfig | null => {
  const token = env.PACKLI_API_TOKEN?.trim();
  const postapont = positiveInts(env.PACKLI_MPL_SERVICE_IDS_POSTAPONT);
  const locker = positiveInt(env.PACKLI_MPL_SERVICE_ID_LOCKER);
  if (!token || !postapont || !locker) return null;
  return {
    baseUrl: (env.PACKLI_API_URL?.trim() || PACKLI_DEFAULT_API_URL).replace(/\/+$/, ""),
    token,
    services: { postapont, locker: [locker] },
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const toNumber = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** A point we can offer: one that takes deliveries (`delivery_available` 1, or true), with an id, a name and an address. */
const toPickupPoint = (value: unknown, kind: MplPointKind, serviceId: number): MplPickupPoint | null => {
  if (!isRecord(value)) return null;
  const { id, name, zip, city, address, position_lat, position_lng, delivery_available } = value;
  if (
    (typeof id !== "number" && typeof id !== "string") ||
    typeof name !== "string" ||
    typeof zip !== "string" ||
    typeof city !== "string" ||
    typeof address !== "string" ||
    (delivery_available !== 1 && delivery_available !== true)
  ) {
    return null;
  }
  return {
    id: String(id),
    kind,
    service_id: serviceId,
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

  /** Every point of every service of the kind; null when any page of any of them fails (a short list would pass for a whole one). */
  private async pointsOf(config: MplDirectoryConfig, kind: MplPointKind): Promise<MplPickupPoint[] | null> {
    const lists = await Promise.all(config.services[kind].map((serviceId) => this.pointsOfService(config, kind, serviceId)));
    return lists.some((list) => list === null) ? null : lists.flatMap((list) => list!);
  }

  private async pointsOfService(
    config: MplDirectoryConfig,
    kind: MplPointKind,
    serviceId: number,
  ): Promise<MplPickupPoint[] | null> {
    const points: MplPickupPoint[] = [];
    let previousFirstId: unknown = undefined;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${config.baseUrl}/v3/provider-places?provider_service_ids[]=${serviceId}&page=${page}&limit=${PAGE_SIZE}`;
      const response = await this.fetcher(url, {
        headers: { Accept: "application/json", Authorization: `Bearer ${config.token}` },
      });
      if (!response.ok) return null;
      const payload: unknown = await response.json();
      if (!isRecord(payload) || !Array.isArray(payload.data)) return null;
      if (!payload.data.length) return points;
      const firstId = isRecord(payload.data[0]) ? payload.data[0].id : undefined;
      // a server that ignores `page` would hand the first page back forever
      if (page > 1 && firstId === previousFirstId) return null;
      previousFirstId = firstId;
      for (const item of payload.data) {
        const point = toPickupPoint(item, kind, serviceId);
        if (point) points.push(point);
      }
    }
    return null;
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

  /** The order's point from our copy of the whole list (the postcode is not needed here); "unavailable" when the list is down. */
  async resolvePickupPoint({ id, kind }: { id: string; kind: MplPointKind; zip?: string | null }) {
    const availability = await this.getAvailability();
    if (!availability.available) return "unavailable" as const;
    return availability.pickup_points.find((point) => point.id === id && point.kind === kind) ?? null;
  }
}
