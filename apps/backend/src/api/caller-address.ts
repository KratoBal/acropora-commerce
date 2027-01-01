import { BlockList, isIP } from "node:net"

/**
 * WHO IS CALLING, AS A COUNTING KEY, from the proxy's `x-real-ip` (Traefik overwrites it, the caller cannot set it):
 *
 *   an IPv4 address                    itself
 *   an IPv4 written as `::ffff:a.b.c.d`  the IPv4: the first half of every such address is zero, one key for all of them otherwise
 *   an IPv6 address                    its first 64 bits: one subscriber holds a whole /64 and could change the rest at every call
 *   private, local, missing, not an address   null, which is NOT counted: were the proxy ever to pass its own gateway's address,
 *                                      a count on it would be one count for the whole shop
 *
 * The storefront holds the same rule (`lib/util/latogato-cim.ts`); the two apps cannot import each other, so both specs hold the same table.
 */
const LOCAL = new BlockList()
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const)
  LOCAL.addSubnet(net, bits, "ipv4")

const v4Key = (address: string) => (LOCAL.check(address, "ipv4") ? null : address)

export const callerKeyOf = (value: string | string[] | undefined | null): string | null => {
  const address = typeof value === "string" ? value.trim() : ""
  if (isIP(address) === 4) return v4Key(address)
  if (isIP(address) !== 6 || address.includes("%")) return null
  // the URL parser writes an IPv6 address one way: lower case, hex groups only, the longest run of zeros as `::`
  const [head, tail] = new URL(`http://[${address}]`).hostname.slice(1, -1).split("::") as [string, string?]
  const left = head ? head.split(":") : []
  const right = tail ? tail.split(":") : []
  const groups = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right].map((group) => parseInt(group, 16))
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff)
    return v4Key([groups[6]! >> 8, groups[6]! & 255, groups[7]! >> 8, groups[7]! & 255].join("."))
  const first = groups[0]!
  // `::` and `::1`, fc00::/7 (unique local), fe80::/10 (link local)
  if (groups.slice(0, 7).every((group) => group === 0) || (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80) return null
  return `${groups
    .slice(0, 4)
    .map((group) => group.toString(16))
    .join(":")}::/64`
}
