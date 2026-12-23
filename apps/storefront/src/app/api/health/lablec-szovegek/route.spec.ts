import { describe, expect, it } from "vitest"

import { en } from "@lib/i18n/dictionary/en"
import { hu } from "@lib/i18n/dictionary/hu"
import { helyorzosKulcsok } from "@lib/i18n/helyorzo"
import { LABLEC_MINTA_SZOVEGEK } from "@modules/lablec-oldalak/minta-allapot"

import { GET } from "./route"

/**
 * A LABLEC-SZOVEGEK KAPUJA (commerce-audit-p1). MI PIROSIT: ha a kapu nullat
 * adna, mikozben egy oldal meg viseli a mintajelzot (az elesitesi lista
 * zoldre futna); ha a kapu szama mas forrasbol jonne, mint a lapon latszo
 * cimke; ha a valasz szoveget (nem csak kulcsot) adna.
 */
describe("GET /api/health/lablec-szovegek", () => {
  it("a Fizetés még nincs egyeztetve (a Szállítás igen): sample_texts_remain, a kulcsokkal", async () => {
    const torzs = await (await GET()).json()
    expect(torzs).toMatchObject({
      status: "sample_texts_remain",
      count: 1,
      keys: ["fizetes"],
    })
  })

  it("a szám a lapon látszó címkék forrásából jön", async () => {
    const torzs = await (await GET()).json()
    expect(torzs.count).toBe(LABLEC_MINTA_SZOVEGEK.length)
  })

  it("csak kulcsot ad, a címke szövegét nem", async () => {
    const szoveg = JSON.stringify(await (await GET()).json())
    for (const m of LABLEC_MINTA_SZOVEGEK) expect(szoveg).not.toContain(m.mit)
  })

  /*
    A JOGI HELYORZOK SZAMA (E6 orzo, acrobot 77687). MI PIROSIT: ha a szam nem a szotar tenyleges jelolt kulcsaibol jonne (egy kitoltott szoveg a szamot nem csokkentene, egy uj helyorzo nem noveln); ha egy nyelv kulcsa ketszer
    szamitana; ha a valasz a helyorzos SZOVEGET (nem csak a kulcsot) adna; ha a status / count a jogi helyorzok miatt megvaltozna (az a Minta adat cimkek szama marad).
  */
  it("a jogi helyorzok kulcsait adja, egyszer mindegyiket, szoveg nelkul", async () => {
    const torzs = await (await GET()).json()
    expect(torzs.legal_placeholder_keys).toEqual(
      Array.from(new Set(helyorzosKulcsok(hu).concat(helyorzosKulcsok(en)))),
    )
    expect(torzs.legal_placeholder_count).toBe(
      torzs.legal_placeholder_keys.length,
    )
    expect(torzs.legal_placeholder_keys).toEqual(
      expect.arrayContaining([
        "guestOrder.privacyNote",
        "guestOrder.problem.liveNote",
        "guestOrder.withdrawal.intro",
        "guestOrder.withdrawal.liveAnimal",
      ]),
    )
    expect(JSON.stringify(torzs)).not.toMatch(/KITÖLTENDŐ|TO BE FILLED/)
  })
})
