import { NextResponse } from "next/server"

import { en } from "@lib/i18n/dictionary/en"
import { hu } from "@lib/i18n/dictionary/hu"
import { helyorzosKulcsok } from "@lib/i18n/helyorzo"
import { LABLEC_MINTA_SZOVEGEK } from "@modules/lablec-oldalak/minta-allapot"

/**
 * HANY LABLEC-OLDAL VISEL MEG NEM EGYEZTETETT SZOVEGET (commerce-audit-p1,
 * acrobot 2026-10-27 19:58 UTC). A Fizetes es a Szallitas oldal a regi bolt
 * 2026-09-02-i szovege; az arak, a kuszobok es a nehez aru Balazs egyeztetesere
 * varnak (d707cf5f). Az elesitesi lista kerdese: nulla-e a szam. Ugyanaz az
 * alak, mint a `kezdolap-minta` kapue: kulcsokat ad, szoveget nem.
 *
 * A JOGI HELYORZOK IS (E6 orzo, acrobot 77687): a kirakat szotaraban nehany jogi szoveg meg `[KITOLTENDO]` jelolest hordoz. A vevo ezt nem latja (a megjelenites leveszi,
 * `helyorzoNelkul`), ezert a `count` nem szamolja: egy lap "Minta adat" cimkeje kozel sem ugyanaz, mint egy jogi szoveg, ami meg nincs megirva. De az elesitesi listanak tudnia kell,
 * hany ilyen maradt: `legal_placeholder_count` es `legal_placeholder_keys` (a szotar kulcsai, mindket nyelven egyszer; szoveg nem). A `status` es a `count` jelentese valtozatlan.
 *
 * `force-dynamic` es `/api` alatt: a build-ideju valasz ne maradjon meg.
 */
export const dynamic = "force-dynamic"

export async function GET() {
  const kulcsok = LABLEC_MINTA_SZOVEGEK.map((m) => m.kulcs)
  const jogiKulcsok = Array.from(
    new Set(helyorzosKulcsok(hu).concat(helyorzosKulcsok(en))),
  )
  return NextResponse.json({
    status: kulcsok.length === 0 ? "ok" : "sample_texts_remain",
    count: kulcsok.length,
    keys: kulcsok,
    legal_placeholder_count: jogiKulcsok.length,
    legal_placeholder_keys: jogiKulcsok,
  })
}
