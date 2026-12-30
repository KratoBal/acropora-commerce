import { LEGAL_TEST_MODE_VERSION } from "./legal-documents";
import { errorText } from "./error-text";

/**
 * THE LEGAL VERSION THE CHECKOUT RECORDS COMES FROM THE OS (acrobot 77796, 2026-12-22: "a környezeti utótag helyett egy forrás legyen").
 *
 * The record on the cart names the version the customer accepted (`aszf_elfogadas.verzio`), and the order confirmation's legal part is the OS's text for exactly
 * that version. Until now the id was built in two places from the environment (`fogyasztobarat-<FOGYASZTOBARAT_ID_HU>`, here and in the storefront), so a new
 * revision of the text meant a deploy and a chance for the two to drift. The OS now holds which version is ACTIVE (Beállítások, Webshop jogi szövegek; OS #3634), and
 * the shop asks it: `GET <OS>/integrations/webshop-legal/active-version`, the same service token the mail render endpoint takes.
 *
 * WHAT STAYS THE ENVIRONMENT'S: the SOURCE the storefront shows (`fogyasztobarat-<id>` is still what the storefront CLAIMS to have shown, and the claim check compares it
 * to the server's own setting, aszf-record.ts), the test mode and the switched-off shop. Only the id the RECORD carries is the OS's.
 *
 * WHEN THE OS CANNOT BE ASKED, THE SHOP GOES ON WITH TODAY'S ID (the fallback, `fogyasztobarat-<id>`), and says so: the result carries its `source`, and
 * `/health/legal-version` shows it. An unreachable OS must not stop the checkout. A last good answer is kept for ten minutes (`os-stale`) before the fallback takes
 * over, so a short outage does not flip the recorded version back and forth. An answer that cannot be a live version is no answer: none marked, the test shop's id,
 * the old shop's id (that one belongs to the switched-off branch), or an id that is not a version id.
 *
 * Settings: ACROPORA_OS_MAIL_RENDER_URL and ACROPORA_OS_MAIL_TOKEN (the mail render's, already set where the mail renders in the OS); the URL of this endpoint is
 * derived from the render URL (same OS), or set directly with ACROPORA_OS_LEGAL_VERSION_URL.
 */
export type LegalVersionSource = "os" | "os-stale" | "fallback";

export type ActiveLegalVersion = {
  /** The id the record carries now. */
  version: string;
  source: LegalVersionSource;
  /** What the OS said about the version: its four texts are all there (null: not asked or no answer). */
  complete: boolean | null;
  /** What the OS said: a confirmation has already gone out with it (null: not asked or no answer). */
  locked: boolean | null;
  /** Why the fallback is in force, or the last failure while a stale answer is served. */
  reason: string | null;
  /** When the answer in use was read from the OS (ISO), or null for the fallback. */
  readAt: string | null;
};

export const LEGAL_VERSION_TIMEOUT_MS = 3000;
/** An answer is fresh this long. */
export const LEGAL_VERSION_TTL_MS = 60_000;
/**
 * A FAILED READ IS REMEMBERED this long (barracuda, #1200): without it, while the OS does not answer, every acceptance at the checkout would wait for the timeout (3 s) and every
 * /health/legal-version call would start a new request. Inside this window the degraded answer (the last good one while it is young enough, else the fallback) is given at once, with no request.
 */
export const LEGAL_VERSION_FAILURE_MS = 20_000;
/** A failed refresh serves the last good answer this long; after that, the fallback. */
export const LEGAL_VERSION_STALE_MS = 10 * 60_000;

const OLD_SHOP_VERSION = "unas-shop-2026-09-29";
const VERSION_ID = /^[A-Za-z0-9][A-Za-z0-9-]{2,62}$/;
const RENDER_TAIL = "/integrations/webshop-mail/render";
const VERSION_TAIL = "/integrations/webshop-legal/active-version";

export type LegalVersionEnv = Record<string, string | undefined>;

export type LegalVersionConfig = { url: string; token: string };

/** The endpoint and the token, or null (not configured: the fallback, with its reason). */
export const legalVersionConfig = (
  env: LegalVersionEnv = process.env,
): LegalVersionConfig | null => {
  const token = env.ACROPORA_OS_MAIL_TOKEN?.trim() ?? "";
  if (!token) return null;
  const direct = env.ACROPORA_OS_LEGAL_VERSION_URL?.trim() ?? "";
  if (/^https?:\/\/[^/\s]+/.test(direct)) return { url: direct, token };
  const render = (env.ACROPORA_OS_MAIL_RENDER_URL?.trim() ?? "").replace(
    /\/+$/,
    "",
  );
  if (!/^https?:\/\/[^/\s]+/.test(render) || !render.endsWith(RENDER_TAIL))
    return null;
  return { url: render.slice(0, -RENDER_TAIL.length) + VERSION_TAIL, token };
};

type Fetcher = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    signal: AbortSignal;
  },
) => Promise<{ status: number; json: () => Promise<unknown> }>;

type Good = {
  version: string;
  complete: boolean | null;
  locked: boolean | null;
  readAt: number;
};

/** What the OS answered, or why it cannot be used. */
type Read =
  { ok: true; value: Omit<Good, "readAt"> } | { ok: false; reason: string };

const readOs = async (
  config: LegalVersionConfig,
  fetcher: Fetcher,
  timeoutMs: number,
): Promise<Read> => {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetcher(config.url, {
      method: "GET",
      headers: { Authorization: `Bearer ${config.token}` },
      signal: abort.signal,
    });
    if (response.status === 401 || response.status === 403)
      return {
        ok: false,
        reason: "az OS nem fogadta el a tokent (ACROPORA_OS_MAIL_TOKEN)",
      };
    if (response.status !== 200)
      return { ok: false, reason: `az OS ${response.status} állapotot adott` };
    const body = (await response.json().catch(() => null)) as {
      version?: unknown;
      complete?: unknown;
      locked?: unknown;
    } | null;
    if (body?.version === null || body?.version === undefined)
      return {
        ok: false,
        reason: "az OS-ben nincs aktív jogi verzió megjelölve",
      };
    if (typeof body.version !== "string" || !VERSION_ID.test(body.version))
      return {
        ok: false,
        reason: "az OS válaszában a verzió nem verzió-azonosító",
      };
    if (body.version === LEGAL_TEST_MODE_VERSION)
      return {
        ok: false,
        reason:
          "az OS a teszt kirakat verzióját adta aktívnak: ezt az éles rekord nem veheti át",
      };
    if (body.version === OLD_SHOP_VERSION)
      return {
        ok: false,
        reason:
          "az OS a mai bolt verzióját adta aktívnak: az a Fogyasztóbarát kapcsoló nélküli ág",
      };
    return {
      ok: true,
      value: {
        version: body.version,
        complete: typeof body.complete === "boolean" ? body.complete : null,
        locked: typeof body.locked === "boolean" ? body.locked : null,
      },
    };
  } catch (error) {
    return {
      ok: false,
      reason: abort.signal.aborted
        ? "az OS nem válaszolt időben"
        : `az OS nem érhető el: ${errorText(error)}`,
    };
  } finally {
    clearTimeout(timer);
  }
};

/**
 * The reader: one per process (the cache and the one in-flight read live in it), or one per test. `fallback` is today's id (`fogyasztobarat-<id>`), asked for at the
 * moment of use so a changed environment is seen.
 */
export const createLegalVersionReader = (
  options: {
    env?: () => LegalVersionEnv;
    fetcher?: Fetcher;
    now?: () => number;
    timeoutMs?: number;
  } = {},
) => {
  const env = options.env ?? (() => process.env);
  const fetcher = options.fetcher ?? (fetch as unknown as Fetcher);
  const now = options.now ?? Date.now;
  const timeoutMs = options.timeoutMs ?? LEGAL_VERSION_TIMEOUT_MS;
  let good: Good | null = null;
  let inflight: Promise<Read> | null = null;
  /** The last failed read and when it failed: inside LEGAL_VERSION_FAILURE_MS no new request is made. */
  let failure: { reason: string; at: number } | null = null;

  const iso = (at: number) => new Date(at).toISOString();

  return async (fallback: string): Promise<ActiveLegalVersion> => {
    const config = legalVersionConfig(env());
    if (!config)
      return {
        version: fallback,
        source: "fallback",
        complete: null,
        locked: null,
        reason: "az OS aktív verzió végpontja nincs beállítva",
        readAt: null,
      };
    if (good && now() - good.readAt < LEGAL_VERSION_TTL_MS)
      return {
        version: good.version,
        source: "os",
        complete: good.complete,
        locked: good.locked,
        reason: null,
        readAt: iso(good.readAt),
      };
    // THE DEGRADED ANSWER: the last good one while it is young enough, else today's id. Given at once, with no request, inside the failure window
    const degraded = (reason: string): ActiveLegalVersion => {
      if (good && now() - good.readAt < LEGAL_VERSION_STALE_MS)
        return {
          version: good.version,
          source: "os-stale",
          complete: good.complete,
          locked: good.locked,
          reason,
          readAt: iso(good.readAt),
        };
      good = null;
      return {
        version: fallback,
        source: "fallback",
        complete: null,
        locked: null,
        reason,
        readAt: null,
      };
    };
    if (failure && now() - failure.at < LEGAL_VERSION_FAILURE_MS)
      return degraded(failure.reason);
    // one read at a time: a burst of checkouts when the answer expires makes one request, not a hundred
    inflight ??= readOs(config, fetcher, timeoutMs).finally(() => {
      inflight = null;
    });
    const read = await inflight;
    if (read.ok) {
      good = { ...read.value, readAt: now() };
      return {
        ...read.value,
        source: "os",
        reason: null,
        readAt: iso(good.readAt),
      };
    }
    failure = { reason: read.reason, at: now() };
    return degraded(read.reason);
  };
};

/** The process's reader. */
export const activeLegalVersion = createLegalVersionReader();
