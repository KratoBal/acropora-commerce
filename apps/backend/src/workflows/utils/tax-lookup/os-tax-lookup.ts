/**
 * THE SHOP ASKS THE OS FOR A COMPANY'S DATA (acrobot 75504, Balázs 2026-12-16 19:18): the buyer types a tax number, the company's name and address fill in
 * from NAV. The customer's browser never calls this: the storefront asks THIS backend, this backend asks the OS with a service token, and the OS asks NAV.
 *
 * Settings:
 *   ACROPORA_OS_TAX_LOOKUP_URL   the OS's endpoint up to the tax number (`.../integrations/webshop-tax/taxpayer`); the number is appended
 *   ACROPORA_OS_TAX_TOKEN        the service token its guard accepts (Authorization: Bearer)
 * Either missing: the lookup is `unavailable`, and the form is filled by hand as before.
 */
export type OsTaxLookupConfig = { url: string; token: string };

export const osTaxLookupConfig = (
  env: NodeJS.ProcessEnv = process.env,
): OsTaxLookupConfig | null => {
  const url = env.ACROPORA_OS_TAX_LOOKUP_URL?.trim().replace(/\/+$/, "") ?? "";
  const token = env.ACROPORA_OS_TAX_TOKEN?.trim() ?? "";
  if (!token || !/^https?:\/\/[^/\s]+/.test(url)) return null;
  return { url, token };
};

/**
 * WHAT THE STOREFRONT GETS: only what fills the form. The tax number is not echoed back (the form has it), and nothing of the OS's answer beyond name and
 * address leaves this file.
 */
export type TaxLookupAnswer =
  | {
      status: "found";
      name: string;
      address: { postal_code: string; city: string; line1: string } | null;
    }
  /** NAV says there is no such taxpayer (or the number is not valid): nothing to fill, and the form says nothing wrong about the buyer's number */
  | { status: "not_found" }
  /** NAV did not say either way: not cached, nothing filled */
  | { status: "unknown" }
  /** the OS or NAV did not answer, or the lookup is not set up: nothing filled */
  | { status: "unavailable" }
  /** a limit holds this try back: nothing filled */
  | { status: "busy" };

type Fetcher = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    signal: AbortSignal;
  },
) => Promise<{ status: number; json: () => Promise<unknown> }>;

export const OS_TAX_TIMEOUT_MS = 8_000;

const text = (value: unknown, max: number): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

/** The OS's answer (`NavTaxpayerLookupResult`) as the answer the shop gives; an odd shape is `unavailable`, never half a company. */
export const answerOf = (body: unknown): TaxLookupAnswer => {
  const result = body as {
    valid?: unknown;
    validityUnknown?: unknown;
    data?: unknown;
  } | null;
  if (!result || typeof result !== "object") return { status: "unavailable" };
  if (result.valid === false)
    return {
      status: result.validityUnknown === true ? "unknown" : "not_found",
    };
  if (result.valid !== true) return { status: "unavailable" };
  const data = result.data as { name?: unknown; address?: unknown } | null;
  const name = text(data?.name, 200);
  if (!name) return { status: "unavailable" };
  const address = data?.address as
    | { postalCode?: unknown; city?: unknown; line1?: unknown }
    | null
    | undefined;
  const postal = text(address?.postalCode, 12);
  const city = text(address?.city, 100);
  const line1 = text(address?.line1, 200);
  return {
    status: "found",
    name,
    address:
      postal && city && line1 ? { postal_code: postal, city, line1 } : null,
  };
};

export const askOsForTaxpayer = async (
  core: string,
  config: OsTaxLookupConfig | null,
  fetcher: Fetcher = fetch as unknown as Fetcher,
  timeoutMs = OS_TAX_TIMEOUT_MS,
): Promise<TaxLookupAnswer> => {
  if (!config) return { status: "unavailable" };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetcher(
      `${config.url}/${encodeURIComponent(core)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${config.token}` },
        signal: abort.signal,
      },
    );
    if (response.status === 429) return { status: "busy" };
    if (response.status !== 200) return { status: "unavailable" };
    return answerOf(await response.json().catch(() => null));
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
};
