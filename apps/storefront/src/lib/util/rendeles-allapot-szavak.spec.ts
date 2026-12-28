import { describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"
import {
  CANCELLED_UNPAID_TEXT_KEYS,
  STATUS_KEY,
  statusTextKeys,
} from "./guest-order"
import { allapotFelirat } from "./rendelesek"

/*
  THE ACCOUNT AND THE GUEST PAGE NAME AN ORDER'S STATE WITH THE SAME WORD (bolt-szovegek dontes 2026-12-28, 1.4). The same
  order read "Feldolgozásra vár" in the account and "Beérkezett" on the guest page. Red when one list changes alone.
*/
describe("az állapot szava a fiókban és a vendégoldalon", () => {
  const kodok = [...Object.keys(STATUS_KEY), "cancelled"]

  for (const nyelv of ["hu", "en"] as const) {
    it(`${nyelv}: minden állapotra ugyanaz`, () => {
      const t = translator(nyelv)
      for (const kod of kodok) {
        const vendeg =
          kod === "cancelled"
            ? CANCELLED_UNPAID_TEXT_KEYS
            : statusTextKeys(kod)!
        expect([
          kod,
          allapotFelirat({ status: kod, label: "?" } as never, t),
        ]).toEqual([kod, t(vendeg.label)])
      }
    })
  }
})
