const header = (
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
) => {
  const value = headers?.[name];
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" && one.trim() ? one.trim() : null;
};

/**
 * WHO IS ASKING. The source is the request's own address (Traefik's `x-real-ip`: the proxy overwrites it, the caller cannot set it). The caller is the signed-in
 * customer; for a guest the visitor key the storefront forwards (`x-acropora-visitor`, a hash of the visitor's address: the backend sees every storefront call
 * from the storefront server's address, so the address alone would be one caller for the whole shop), and without one the source itself. The visitor key is
 * only as good as its sender, so every user of this also limits by source.
 */
export const whoIsAsking = (req: {
  auth_context?: { actor_id?: string };
  headers?: Record<string, string | string[] | undefined>;
}): { caller: string | null; source: string | null } => {
  const address = header(req.headers, "x-real-ip");
  const source = address ? `ip:${address}` : null;
  const customerId = req.auth_context?.actor_id;
  if (customerId) return { caller: `customer:${customerId}`, source };
  const visitor = header(req.headers, "x-acropora-visitor");
  if (visitor && /^[a-f0-9]{16,64}$/.test(visitor))
    return { caller: `visitor:${visitor}`, source };
  return { caller: source, source };
};
