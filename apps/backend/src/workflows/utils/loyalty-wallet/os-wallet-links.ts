/**
 * THE SIGNED-IN CUSTOMER'S LOYALTY CARD LINKS, FROM THE OS (card cbbf69e9, Balázs 2026-12-15: the account offers the loyalty card for the phone).
 * The OS holds the card; this file only asks it, with the customer id of the SESSION (the route passes nothing else), and tells the account what to show.
 *
 * Settings:
 *   ACROPORA_OS_WALLET_URL     the OS endpoint's address up to `.../integrations/webshop-wallet` (this file adds `/customers/<id>`)
 *   ACROPORA_OS_WALLET_TOKEN   the service token its guard accepts (Authorization: Bearer), a record of its own
 *
 * THE ANSWER IS ACCESS TO A CUSTOMER'S NAME AND NUMBER FOR UP TO 180 DAYS (barracuda 73905): it is asked per request, never cached, never logged
 * (neither the links nor the customer id), and goes only to the customer the session names.
 *
 *   card         the OS answered with the links
 *   none         the OS knows no card for this customer (a sentence for the customer, not a failure)
 *   unavailable  the OS did not answer, refused, answered nonsense, or knows the card but has no usable link for it (the customer is told to try later; nothing is retried here)
 */
export type OsWalletConfig = { url: string; token: string };

export type WalletLinksResult =
  | { status: "card"; apple: string | null; google: string | null }
  | { status: "none" }
  | { status: "unavailable" };

export const osWalletConfig = (
  env: NodeJS.ProcessEnv = process.env,
): OsWalletConfig | null => {
  const url = env.ACROPORA_OS_WALLET_URL?.trim().replace(/\/+$/, "") ?? "";
  const token = env.ACROPORA_OS_WALLET_TOKEN?.trim() ?? "";
  // ONLY https: the service token travels in a header, and a mistyped `http://` setting would send it in the clear (barracuda on #1080)
  if (!token || !/^https:\/\/[^/\s]+/.test(url)) return null;
  return { url, token };
};

type Fetcher = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    signal: AbortSignal;
    cache?: "no-store";
  },
) => Promise<{ status: number; json: () => Promise<unknown> }>;

export const OS_WALLET_TIMEOUT_MS = 5_000;

/** A link the customer's browser is sent to: a full https address, of a sane length (the OS's own are ~200 characters). */
const linkOf = (value: unknown): string | null =>
  typeof value === "string" &&
  value.length <= 2000 &&
  /^https:\/\/[^\s/]+\/\S*$/.test(value)
    ? value
    : null;

export const walletLinksOf = async (
  customerId: string,
  config: OsWalletConfig | null,
  fetcher: Fetcher = fetch as unknown as Fetcher,
  timeoutMs = OS_WALLET_TIMEOUT_MS,
): Promise<WalletLinksResult> => {
  if (!config || !customerId) return { status: "unavailable" };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    const response = await fetcher(
      `${config.url}/customers/${encodeURIComponent(customerId)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${config.token}` },
        signal: abort.signal,
        cache: "no-store",
      },
    );
    if (response.status !== 200) return { status: "unavailable" };
    const body = (await response.json().catch(() => null)) as {
      card?: unknown;
      apple?: unknown;
      google?: unknown;
    } | null;
    if (body?.card === false) return { status: "none" };
    if (body?.card !== true) return { status: "unavailable" };
    const apple = linkOf(body.apple);
    const google = linkOf(body.google);
    // a card with no usable link is no card to show, but it IS a card (the OS says so with both links null when the wallet is off,
    // card 50df4bfe): "unavailable", never "none", or the customer is told they have no card
    return apple || google
      ? { status: "card", apple, google }
      : { status: "unavailable" };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
};
