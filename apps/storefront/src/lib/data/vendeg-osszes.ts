// NINCS `server-only` IMPORT, mint a `megosztott-korlat.ts`-ben: csak "use server" fajlok es egy API-utvonal hivjak.
import { latogatoCimKulcs } from "@lib/util/latogato-cim"
import {
  engedelyezett,
  VENDEG_OSSZES_KORLAT,
  VENDEG_OSSZES_NAP,
} from "@lib/util/vendeg-korlat"
import { megosztottKorlat } from "./megosztott-korlat"

const rovid = megosztottKorlat("vendeg-osszes", VENDEG_OSSZES_KORLAT)
const nap = megosztottKorlat("vendeg-osszes-nap", VENDEG_OSSZES_NAP)

/**
 * Szabad-e ennek a latogatonak ujabb vendeg-rendeles hivast kuldeni, barmelyik uton. A kulcs a belepesevel azonos
 * (`latogato-cim.ts`: az `x-real-ip`, IPv6-nal a /64); ha nem szamolhato, nincs korlat (nincs kozos kulcs).
 */
export async function vendegOsszesEngedelyezett(fejlec: {
  get(nev: string): string | null
}): Promise<boolean> {
  const kulcs = latogatoCimKulcs(fejlec.get("x-real-ip"))
  return (
    (await engedelyezett(rovid, kulcs)) && (await engedelyezett(nap, kulcs))
  )
}
