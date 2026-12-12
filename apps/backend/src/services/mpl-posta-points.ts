import { randomUUID } from "node:crypto";

import {
  DEFAULT_PICKUP_POINT_SEARCH_LIMIT,
  MAX_PICKUP_POINT_SEARCH_LIMIT,
  matchesPickupPointSearch,
} from "./pickup-point-search";
import type {
  MplPickupPoint,
  MplPickupPointSearch,
  MplPointKind,
  MplServicePointType,
} from "./mpl-pickup-points";

/**
 * THE MPL POINTS STRAIGHT FROM THE MAGYAR POSTA (card 0588e52b; Balázs, 2026-12-12: MPL directly, not through Packli; acrobot 71135).
 * The MPL API v2 (MPLAPI_openapi.yaml and the technical description V2.3, www.posta.hu/api, read through the quarantine reader on
 * 2026-12-12) has NO full point list: `POST /v2/mplapi/deliveryplace` answers a postcode or a city, filtered by service point type
 * (PM post office, PP Postapont partner, CS parcel locker). So this directory asks per search, and an order's point is checked by
 * asking again for the postcode the point stands at: only what the Posta answers for that postcode is stored.
 *
 * NOTHING HERE IS MEASURED AGAINST THE POSTA YET: there are no keys (sandbox or live). The request and answer shapes are the spec's,
 * as the quarantine reader summarised it; the type codes' meaning (PM, PP, CS) is read from their names. The first sandbox call must
 * measure both. Until there are keys, the directory is "not configured", and the MPL point options are refused at the checkout.
 *
 * AUTH: OAuth2 client credentials (`POST /oauth2/token`, Basic client id and secret, `grant_type` in the body); every call carries the
 * bearer token, the customer code (`X-Accounting-Code`) and a fresh GUID (`X-Request-Id`). The token is kept until shortly before its
 * `expires_in` (the spec's text says 3600 s, its example 1799: the answer decides). The two hosts are fixed: which one is chosen by
 * `MPL_API_ENV`, never by a URL from the configuration, and there is no default (the live host is never reached by an unset value).
 */
export const MPL_API_HOSTS = {
  sandbox: "https://sandbox.api.posta.hu",
  production: "https://core.api.posta.hu",
} as const;

export type MplApiConfig = {
  host: string;
  clientId: string;
  clientSecret: string;
  accountingCode: string;
};

/** Which service point types a kind of option offers: a Postapont is a post office or a partner site, a locker is a locker. */
export const MPL_POINT_TYPES: Record<MplPointKind, readonly MplServicePointType[]> = {
  postapont: ["PM", "PP"],
  locker: ["CS"],
};

const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
/**
 * BOTH CALLS RUN INSIDE A CUSTOMER'S CHECKOUT REQUEST (the point search, the point check), so a slow Posta must not hold it: past this
 * the call is aborted and the source is "unavailable" (barracuda, #978).
 */
const REQUEST_TIMEOUT_MS = 10_000;
const SEARCH_CACHE_MAX = 500;
/**
 * THE SEARCH'S SHARE OF THE POSTA (card 0588e52b, barracuda #978): the point search is public, and a city the cache has not seen is a
 * Posta call. A visitor is limited by the storefront (it sees the visitor; this backend sees the storefront's address), so this is the
 * ceiling for every caller together, a direct one included: at most this many UNCACHED search calls in the window, per instance. Past
 * it a new search answers "busy" (cached searches still answer). The point CHECK at an order's placement does not count and is never
 * refused by it: a flood of searches must not stop a real order.
 */
export const POSTA_SEARCH_BUDGET = { max: 120, windowMs: 10 * 60 * 1000 } as const;
/**
 * WHAT A CITY CAN LOOK LIKE (letters, then letters, spaces, dots, dashes and apostrophes; 2 to 40): anything else is not asked of the
 * Posta at all ("x1y2", a long paste). "Budapest 13" is not one, but its first word is.
 */
const CITY_SHAPE = /^\p{L}[\p{L}\p{M} .'’-]{1,39}$/u;
/** Renew the token this long before the answer says it expires. */
const TOKEN_MARGIN_MS = 60 * 1000;

/** The setting from the environment; null when anything is missing or the environment is not one of the two. */
export const mplApiConfig = (env: NodeJS.ProcessEnv = process.env): MplApiConfig | null => {
  const which = env.MPL_API_ENV?.trim();
  const clientId = env.MPL_API_CLIENT_ID?.trim();
  const clientSecret = env.MPL_API_CLIENT_SECRET?.trim();
  const accountingCode = env.MPL_ACCOUNTING_CODE?.trim();
  if ((which !== "sandbox" && which !== "production") || !clientId || !clientSecret || !accountingCode) return null;
  return { host: MPL_API_HOSTS[which], clientId, clientSecret, accountingCode };
};

/**
 * `redirect: "error"`: the token request carries the client secret in its Basic header, and the fixed host only fixes the first hop;
 * a redirect must not carry it on (barracuda, #978; the same as the AquaWiz client, #3433).
 */
type PostaFetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; redirect: "error"; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : typeof value === "number" ? String(value) : null;

const coordinate = (value: unknown): number | null => {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

const SERVICE_POINT_TYPES: readonly string[] = ["PM", "PP", "CS"];

/**
 * One answer element as a point we can offer, or null: an id, a name, a full address, and a type the option's kind allows. Only these
 * fields are taken over (a whitelist); the raw answer is never logged or kept.
 */
const toPoint = (value: unknown, kind: MplPointKind): MplPickupPoint | null => {
  if (!isRecord(value)) return null;
  const result = Array.isArray(value.deliveryplacesQueryResult)
    ? value.deliveryplacesQueryResult[0]
    : value.deliveryplacesQueryResult;
  if (!isRecord(result)) return null;
  if (Array.isArray(result.errors) && result.errors.length) return null;
  const types = Array.isArray(value.servicePointType) ? value.servicePointType : [value.servicePointType];
  const type = types.find(
    (candidate): candidate is MplServicePointType =>
      typeof candidate === "string" &&
      SERVICE_POINT_TYPES.includes(candidate) &&
      MPL_POINT_TYPES[kind].includes(candidate as MplServicePointType),
  );
  const id = text(result.id);
  const name = text(result.deliveryplace);
  const zip = text(result.postCode);
  const city = text(result.city);
  const address = text(result.address);
  if (!type || !id || !name || !zip || !city || !address) return null;
  return {
    id,
    kind,
    service_point_type: type,
    name,
    zip,
    city,
    address,
    lat: coordinate(result.geocodeLat),
    lng: coordinate(result.geocodeLong),
  };
};

type Query = { postCode: string } | { city: string };

export class MplPostaPointsService {
  private readonly fetcher: PostaFetch;
  private readonly now: () => number;
  private readonly config: () => MplApiConfig | null;
  private readonly timeoutMs: number;
  private token: { value: string; expiresAt: number } | null = null;
  private readonly cache = new Map<string, { expiresAt: number; points: MplPickupPoint[] }>();
  /** The uncached search calls in the budget's window (their times). */
  private searchCalls: number[] = [];
  // never yet: any clock's first window warns (0 would not, on a clock that starts at 0)
  private budgetWarnedAt = Number.NEGATIVE_INFINITY;

  constructor({
    fetcher = fetch as unknown as PostaFetch,
    now = Date.now,
    config = () => mplApiConfig(),
    timeoutMs = REQUEST_TIMEOUT_MS,
  }: { fetcher?: PostaFetch; now?: () => number; config?: () => MplApiConfig | null; timeoutMs?: number } = {}) {
    this.fetcher = fetcher;
    this.now = now;
    this.config = config;
    this.timeoutMs = timeoutMs;
  }

  private async bearer(config: MplApiConfig): Promise<string | null> {
    if (this.token && this.token.expiresAt > this.now()) return this.token.value;
    const basic = Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64");
    const response = await this.fetcher(`${config.host}/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: "grant_type=client_credentials",
      redirect: "error",
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    const value = isRecord(payload) ? text(payload.access_token) : null;
    const seconds = isRecord(payload) ? coordinate(payload.expires_in) : null;
    if (!value || !seconds || seconds <= 0) return null;
    this.token = { value, expiresAt: this.now() + seconds * 1000 - TOKEN_MARGIN_MS };
    return value;
  }

  /** The points of these types for one postcode or one city; null when the Posta cannot be asked (or answers an error). */
  private async deliveryPlaces(
    config: MplApiConfig,
    query: Query,
    kind: MplPointKind,
    search = false,
  ): Promise<MplPickupPoint[] | null | "busy"> {
    const key = `${kind}|${JSON.stringify(query)}`;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > this.now()) return cached.points;
    if (search) {
      const since = this.now() - POSTA_SEARCH_BUDGET.windowMs;
      this.searchCalls = this.searchCalls.filter((at) => at > since);
      if (this.searchCalls.length >= POSTA_SEARCH_BUDGET.max) return "busy";
      this.searchCalls.push(this.now());
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const bearer = await this.bearer(config);
      if (!bearer) return null;
      const response = await this.fetcher(`${config.host}/v2/mplapi/deliveryplace`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${bearer}`,
          "X-Accounting-Code": config.accountingCode,
          "X-Request-Id": randomUUID(),
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ deliveryplacesQuery: query, servicePointType: MPL_POINT_TYPES[kind] }),
        redirect: "error",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      // an expired token is answered 401: one new token, one more try
      if (response.status === 401 && attempt === 0) {
        this.token = null;
        continue;
      }
      if (!response.ok) return null;
      const payload: unknown = await response.json();
      if (!Array.isArray(payload)) return null;
      const points = payload
        .map((item) => toPoint(item, kind))
        .filter((point): point is MplPickupPoint => point !== null);
      if (this.cache.size >= SEARCH_CACHE_MAX) this.cache.delete(this.cache.keys().next().value as string);
      this.cache.set(key, { expiresAt: this.now() + SEARCH_CACHE_TTL_MS, points });
      return points;
    }
    return null;
  }

  /** True once per budget window when the search's budget ran out: the route logs it, without a line per refused search. */
  takeBudgetWarning(): boolean {
    const since = this.now() - POSTA_SEARCH_BUDGET.windowMs;
    if (this.searchCalls.filter((at) => at > since).length < POSTA_SEARCH_BUDGET.max) return false;
    if (this.budgetWarnedAt > since) return false;
    this.budgetWarnedAt = this.now();
    return true;
  }

  /**
   * A SEARCH, AS THE CHECKOUT TYPES IT: four digits are a postcode; a shorter number finds nothing (the Posta takes no postcode
   * prefix); anything else is a city, and if the whole text is not one, its first word is, and the rest narrows the list ("budapest
   * teréz"). Within the answer every word must match, as in the other pickers (`matchesPickupPointSearch`).
   */
  async searchPickupPoints({
    query,
    kind,
    limit = DEFAULT_PICKUP_POINT_SEARCH_LIMIT,
  }: {
    query: string;
    kind: MplPointKind;
    limit?: number;
  }): Promise<MplPickupPointSearch> {
    const config = this.config();
    if (!config) return { available: false, reason: "not_configured" };
    const trimmed = query.trim().replace(/\s+/g, " ");
    try {
      let points: MplPickupPoint[] | null | "busy";
      if (/^\d{4}$/.test(trimmed)) {
        points = await this.deliveryPlaces(config, { postCode: trimmed }, kind, true);
      } else if (/^\d{1,3}$/.test(trimmed)) {
        points = [];
      } else {
        // only what looks like a city is asked of the Posta: the whole text, then its first word
        const first = trimmed.split(" ")[0]!;
        const cities = [trimmed, first].filter((city, i, all) => CITY_SHAPE.test(city) && all.indexOf(city) === i);
        points = [];
        for (const city of cities) {
          points = await this.deliveryPlaces(config, { city }, kind, true);
          if (points === "busy" || !points || points.length) break;
        }
      }
      if (points === "busy") return { available: false, reason: "busy" };
      if (!points) return { available: false, reason: "service_unavailable" };
      const matches = /^\d{4}$/.test(trimmed)
        ? points
        : points.filter((point) => matchesPickupPointSearch(point, trimmed) || point.city.toLowerCase() === trimmed.toLowerCase());
      matches.sort((a, b) => a.zip.localeCompare(b.zip) || a.name.localeCompare(b.name, "hu"));
      return {
        available: true,
        pickup_points: matches.slice(0, Math.min(Math.max(limit, 1), MAX_PICKUP_POINT_SEARCH_LIMIT)),
        count: matches.length,
      };
    } catch {
      return { available: false, reason: "service_unavailable" };
    }
  }

  /**
   * AN ORDER'S POINT, CHECKED AT THE POSTA: asked again for the postcode the browser says the point stands at, and taken only if the
   * Posta lists this id there, of the option's kind. A wrong postcode or id is no point; "unavailable" when the Posta cannot be asked.
   */
  async resolvePickupPoint({
    id,
    kind,
    zip,
  }: {
    id: string;
    kind: MplPointKind;
    zip?: string | null;
  }): Promise<MplPickupPoint | null | "unavailable"> {
    const config = this.config();
    if (!config) return "unavailable";
    if (typeof zip !== "string" || !/^\d{4}$/.test(zip.trim())) return null;
    try {
      // the order's check: never counted against the search's budget, never refused by it
      const points = await this.deliveryPlaces(config, { postCode: zip.trim() }, kind);
      if (!points || points === "busy") return "unavailable";
      return points.find((point) => point.id === id) ?? null;
    } catch {
      return "unavailable";
    }
  }
}
