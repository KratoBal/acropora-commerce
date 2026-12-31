import { describe, expect, it } from "vitest"

import { latogatoCimKulcs } from "./latogato-cim"

/*
  WHAT TURNS THIS RED: two visitors under one key (every IPv4 written as IPv6, a private address); one subscriber with many keys (a whole /64).
  The backend's `direct-caller-limits.unit.spec.ts` holds the same table.
*/
describe("a látogató kulcsa", () => {
  it.each([
    ["198.51.100.7", "198.51.100.7"],
    [" 198.51.100.7 ", "198.51.100.7"],
    ["::ffff:198.51.100.7", "198.51.100.7"],
    ["::ffff:c633:6407", "198.51.100.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:DB8:1:2:ffff::1", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["2001:db8:1:3::1", "2001:db8:1:3::/64"],
    ["10.1.2.3", null],
    ["100.64.0.1", null],
    ["127.0.0.1", null],
    ["172.18.0.1", null],
    ["172.32.0.1", "172.32.0.1"],
    ["192.168.1.1", null],
    ["::ffff:172.18.0.1", null],
    ["::1", null],
    ["::", null],
    ["fd00::1", null],
    ["fe80::1", null],
    ["fe80::1%eth0", null],
    ["not an address", null],
    ["198.51.100.7, 10.0.0.1", null],
    ["", null],
    [undefined, null],
  ])("%s: %s", (ertek, kulcs) => expect(latogatoCimKulcs(ertek)).toBe(kulcs))
})
