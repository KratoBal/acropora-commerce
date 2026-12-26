import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

/**
 * A LEIRASOKBA AGYAZOTT, A REGI PLATFORMRÓL MENTETT KEPEK A KIRAKATBAN (K4, card c49fa456, 2026-12-18).
 *
 * Az OS a vetitesnel a regi platform (shop.unas.hu) hat kepenek cimet a bolt sajat utjara irja at (`/images/leiras/unas-<nev>`): ez a
 * fajlok oldala. PAR: acropora-os `apps/api/src/integrations/medusa/medusa-description-images.ts`, `SAVED_IMAGE_COPIES`. Ket repo, kozos
 * csomag nelkul: ha egy nev ott elter az itteni fajlnevtol, a kep CSENDBEN eltorik azon az egy lapon. A lenyomat a 2026-09-07-i mentes
 * jegyzekebol valo (a mentett fajlok sha256-ja): igy egy cserelt vagy csonkolt fajl is pirosit.
 *
 * MI PIROSIT: ha egy nev hianyzik a mappabol; ha egy fajl tartalma elter a mentettol; ha a mappaban olyan fajl all, amit a lista nem nevez.
 */
const MAPPA = join(__dirname, "../../../public/images/leiras")

const MENTETT: Record<string, string> = {
  "unas-aquaforest-bio-sand-75kg.png":
    "3ce5465840ee9dde6131eb3da54cdb2077ff950be5f079775c1a48c6ee6a6091",
  "unas-catalog-07.jpeg":
    "0092de44f7b94a136e94999a54eb97d6c03482c893cf41e10c51497e75b75a06",
  "unas-catalog-08.jpeg":
    "ef5e1351111fed33e523b3278ec860d188c444a150d4d654f81c0ecb0ff4d4bd",
  "unas-maxspect-rsx_2.jpeg":
    "700b8b342262921b151131903762738d84a23cbb13316f729a8a1eb569df82d8",
  "unas-maxspect.png":
    "311423bdcbb825d556e837c8c2f5b1e1864485f1ed616a93dcf4ff430339ce6e",
  "unas-r5-highlight-1.jpeg":
    "d9decf83009fe10ca01813fcad3736aa7b67ef62710ff150d94b6e4a7caba46c",
}

describe("a leírásba ágyazott, mentett képek a kirakatban", () => {
  it("minden névhez ott a fájl, a mentett tartalommal", () => {
    for (const [nev, lenyomat] of Object.entries(MENTETT)) {
      const ut = join(MAPPA, nev)
      expect(existsSync(ut), nev).toBe(true)
      expect(
        createHash("sha256").update(readFileSync(ut)).digest("hex"),
        nev,
      ).toBe(lenyomat)
    }
  })

  it("a mappában nincs a listán kívüli fájl", () => {
    expect(readdirSync(MAPPA).sort()).toEqual(Object.keys(MENTETT).sort())
  })
})
