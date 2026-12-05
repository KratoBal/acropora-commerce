/**
 * THE DETERMINISTIC DOWNLOADER FOR THE OLD BLOG'S IMAGES (task t-20261205-blog-atkoltozes, slice A).
 *
 * The quarantine reader is for TEXT (it returns an extract, not a file), so the images come through this guard instead, and it hands bytes
 * only to `inspectBlogImage`, never to anything that reads them as text or code:
 * - ONLY THE NAMED HOSTS: the address must be http(s), on one of `allowedHosts` (exact, lower case), on the default port, with no user or
 *   password in it. A list of image addresses from a scraped page is untrusted input; without the list it could point anywhere, an internal
 *   service included.
 * - REDIRECTS ARE FOLLOWED BY HAND, at most `maxRedirects`, and every hop is checked by the same rule: a redirect cannot leave the hosts.
 * - THE BODY IS READ WITH A CAP: a declared length over the cap is refused before reading, and a body that grows past it is cut off.
 * - A TIME LIMIT on the whole request.
 *
 * It throws a `DownloadRefused` with a short reason code; the caller writes the reason into its report and goes on with the next image.
 */
export class DownloadRefused extends Error {
  constructor(
    readonly reason: "ADDRESS" | "HOST" | "REDIRECT" | "HTTP" | "TOO_LARGE" | "TIMEOUT" | "NETWORK",
    message: string,
  ) {
    super(message)
    this.name = "DownloadRefused"
  }
}

export interface DownloadOptions {
  readonly allowedHosts: readonly string[]
  readonly maxBytes: number
  readonly timeoutMs?: number
  readonly maxRedirects?: number
  readonly fetchImpl?: typeof fetch
}

/** The address as a URL, or a refusal naming why it is not taken. */
export const checkedAddress = (raw: string, allowedHosts: readonly string[]): URL => {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new DownloadRefused("ADDRESS", "not an absolute address")
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new DownloadRefused("ADDRESS", `scheme ${url.protocol} is not taken`)
  if (url.username || url.password) throw new DownloadRefused("ADDRESS", "an address with a user or password is not taken")
  if (url.port) throw new DownloadRefused("ADDRESS", "an address with its own port is not taken")
  const hosts = allowedHosts.map((host) => host.toLowerCase())
  if (!hosts.includes(url.hostname.toLowerCase())) throw new DownloadRefused("HOST", `host ${url.hostname} is not on the list`)
  return url
}

export const downloadImage = async (raw: string, options: DownloadOptions): Promise<Uint8Array> => {
  const fetchImpl = options.fetchImpl ?? fetch
  const maxRedirects = options.maxRedirects ?? 3
  const signal = AbortSignal.timeout(options.timeoutMs ?? 20_000)
  let url = checkedAddress(raw, options.allowedHosts)
  for (let hop = 0; ; hop += 1) {
    let response: Response
    try {
      response = await fetchImpl(url, { redirect: "manual", signal, headers: { Accept: "image/*" } })
    } catch (cause) {
      const timedOut = (cause as { name?: unknown })?.name === "TimeoutError" || (cause as { name?: unknown })?.name === "AbortError"
      throw new DownloadRefused(timedOut ? "TIMEOUT" : "NETWORK", timedOut ? "no answer in time" : "the host was not reached")
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location")
      if (!location || hop >= maxRedirects) throw new DownloadRefused("REDIRECT", "too many redirects, or one without a target")
      url = checkedAddress(new URL(location, url).toString(), options.allowedHosts)
      continue
    }
    if (response.status !== 200) throw new DownloadRefused("HTTP", `HTTP ${response.status}`)
    const declared = Number(response.headers.get("content-length") ?? "")
    if (Number.isFinite(declared) && declared > options.maxBytes) throw new DownloadRefused("TOO_LARGE", `declared ${declared} bytes`)
    return readCapped(response, options.maxBytes)
  }
}

const readCapped = async (response: Response, maxBytes: number): Promise<Uint8Array> => {
  if (!response.body) return new Uint8Array(await response.arrayBuffer())
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      throw new DownloadRefused("TOO_LARGE", `over ${maxBytes} bytes`)
    }
    chunks.push(value)
  }
  return new Uint8Array(Buffer.concat(chunks))
}
