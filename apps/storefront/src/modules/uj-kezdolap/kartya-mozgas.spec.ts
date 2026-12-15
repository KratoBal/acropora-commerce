import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * A KARTYA HOVER (Picasso Mozgas, SPEC B): emelkedes -4 px, arnyek, a kep x1,04 (500 ms); csokkentett mozgasnal egyik sem. A harom kartya (kezdolap, "mert ezt neztek", a termeklap kapcsolodo sora) EGY szabalyt
 * kovet. MI PIROSIT: ha egy kartya visszaesik -2 px-re; ha a kep nem nagyodik; ha a csokkentett mozgas kikapcsolasa hianyzik; ha az emelkedes az idotartam-tokent elhagyja.
 */
const FAJLOK = [
  "modules/uj-kezdolap/termek-kartya/index.tsx",
  "modules/uj-kezdolap/mert-ezt-nezted/index.tsx",
  "modules/products/components/related-products/a2-kartya.tsx",
]

describe("a kartya hover mozgasa", () => {
  for (const fajl of FAJLOK)
    it(`${fajl}: -4 px, arnyek, kep x1,04, csokkentett mozgasnal nincs`, () => {
      const forras = readFileSync(join(__dirname, "..", "..", fajl), "utf-8")
      expect(forras).toContain("hover:-translate-y-1 ")
      expect(forras).toContain("hover:shadow-[var(--sh-hover)]")
      expect(forras).toContain("motion-reduce:hover:translate-y-0")
      expect(forras).toContain("duration-[var(--dur-base)]")
      expect(forras).toMatch(/group-hover(\/kartya)?:scale-\[1\.04\]/)
      expect(forras).toMatch(/motion-reduce:group-hover(\/kartya)?:scale-100/)
      expect(forras).not.toContain("hover:-translate-y-0.5")
    })
})
