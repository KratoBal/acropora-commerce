import { BlockList, isIP } from "node:net"

/**
 * A LATOGATO KULCSA A SZAMLALOKHOZ, a proxy `x-real-ip` fejlecebol (a Traefik felulirja, a latogato nem allithatja):
 *
 *   IPv4 cim                             onmaga
 *   `::ffff:a.b.c.d` alaku IPv4            az IPv4: ezeknek az elso fele csupa nulla, kulonben mind egy kulcs lenne
 *   IPv6 cim                             az elso 64 bitje: egy elofizeto egy egesz /64-et kap, a tobbit hivasonkent valthatna
 *   privat, helyi, hianyzo, nem cim        null, ezt NEM szamoljuk: ha a proxy valaha a sajat atjaroja cimet adna, az egesz bolt egy
 *                                        keretben allna
 *
 * A hatterben ugyanez all (`apps/backend/src/api/caller-address.ts`); a ket app nem importalhatja egymast, a ket spec ugyanazt a tablat tartja.
 */
const HELYI = new BlockList()
for (const [halo, bit] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
] as const)
  HELYI.addSubnet(halo, bit, "ipv4")

const v4Kulcs = (cim: string) => (HELYI.check(cim, "ipv4") ? null : cim)

export function latogatoCimKulcs(
  ertek: string | null | undefined,
): string | null {
  const cim = ertek?.trim() ?? ""
  if (isIP(cim) === 4) return v4Kulcs(cim)
  if (isIP(cim) !== 6 || cim.includes("%")) return null
  // az URL-ertelmezo egyfelekepp irja az IPv6 cimet: kisbetu, csak hexa csoport, a leghosszabb nulla-sor `::`
  const [eleje, vege] = new URL(`http://[${cim}]`).hostname
    .slice(1, -1)
    .split("::")
  const bal = eleje ? eleje.split(":") : []
  const jobb = vege ? vege.split(":") : []
  const csoportok = [
    ...bal,
    ...Array<string>(8 - bal.length - jobb.length).fill("0"),
    ...jobb,
  ].map((c) => parseInt(c, 16))
  if (csoportok.slice(0, 5).every((c) => c === 0) && csoportok[5] === 0xffff)
    return v4Kulcs(
      [
        csoportok[6]! >> 8,
        csoportok[6]! & 255,
        csoportok[7]! >> 8,
        csoportok[7]! & 255,
      ].join("."),
    )
  const elso = csoportok[0]!
  // `::` es `::1`, fc00::/7 (helyi hasznalatu), fe80::/10 (kapcsolat-helyi)
  if (
    csoportok.slice(0, 7).every((c) => c === 0) ||
    (elso & 0xfe00) === 0xfc00 ||
    (elso & 0xffc0) === 0xfe80
  )
    return null
  return `${csoportok
    .slice(0, 4)
    .map((c) => c.toString(16))
    .join(":")}::/64`
}
