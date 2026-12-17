import { describe, expect, it } from "vitest"

import { vanMentettAlapCim } from "./penztar-cim-elovalasztas"

const kosar = (orszagok = ["hu"]) =>
  ({
    id: "c",
    region: { countries: orszagok.map((iso_2) => ({ iso_2 })) },
  }) as never
const cim = (over: Record<string, unknown>) => ({
  id: "a",
  country_code: "hu",
  is_default_shipping: false,
  is_default_billing: false,
  ...over,
})
const vevo = (addresses: unknown[]) => ({ id: "v", addresses }) as never

/** Van-e mentett alapertelmezett cim: ettol kezdve a penztar a cim-lepessel indul (barracuda #1138). MI PIROSIT: ha vendegnel, alapertelmezes nelkuli cimnel vagy region kivuli cimnel is igaz. */
describe("a mentett alapértelmezett cím megléte", () => {
  it("true for a default shipping or a default billing address in the region", () => {
    expect(
      vanMentettAlapCim(kosar(), vevo([cim({ is_default_shipping: true })])),
    ).toBe(true)
    expect(
      vanMentettAlapCim(kosar(), vevo([cim({ is_default_billing: true })])),
    ).toBe(true)
  })
  it("false for a guest, no addresses, no default, or a default outside the region", () => {
    expect(vanMentettAlapCim(kosar(), null)).toBe(false)
    expect(vanMentettAlapCim(kosar(), vevo([]))).toBe(false)
    expect(vanMentettAlapCim(kosar(), vevo([cim({})]))).toBe(false)
    expect(
      vanMentettAlapCim(
        kosar(),
        vevo([cim({ is_default_shipping: true, country_code: "de" })]),
      ),
    ).toBe(false)
    expect(
      vanMentettAlapCim(null, vevo([cim({ is_default_shipping: true })])),
    ).toBe(false)
  })
})
