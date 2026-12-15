import { readFileSync } from "node:fs"
import { join } from "node:path"

import { describe, expect, it } from "vitest"

/**
 * A GOMB-SZINTEK CSERE ELSO KORE (Picasso Gomb-szintek, 4/5): a vendeg-rendeles, a fiok es a rendeles-atruhazas gombjai a KOZOS `A2Button`-t hasznaljak, nem a regi `Button`-t. MI PIROSIT: ha egy ilyen fajl ujra a regi,
 * kapcsolo-nelkuli `Button`-t importalja a ui-bol (az A v2-ben fekete gomb maradna), vagy elveszne az `A2Button` import. A fajl-lista a csere hatokore; uj fajl hozzaadasa ide kerul.
 */
const KOR = [
  "guest-order/components/withdrawal-form.tsx",
  "guest-order/components/problem-report-form.tsx",
  "guest-order/components/guest-order-view.tsx",
  "guest-order/components/guest-order-form.tsx",
  "guest-order/components/guest-invoice.tsx",
  "account/components/verify-account/index.tsx",
  "account/components/rendeles-elallas/index.tsx",
  "account/components/address-card/edit-address-modal.tsx",
  "account/components/address-card/add-address.tsx",
  "order/components/transfer-actions/index.tsx",
  "order/components/transfer-confirm/index.tsx",
  // 3/4: a kosar-legordulo, a Link-fizetes, a hirlevel-link urlap, a kosar-eltérés sav
  "layout/components/cart-dropdown/index.tsx",
  "rendeles-fizetese/components/link-fizetes.tsx",
  "hirlevel/components/hirlevel-link-urlap.tsx",
  "layout/components/cart-mismatch-banner/index.tsx",
]

describe("a gomb-szintek cserejenek hatokore", () => {
  for (const fajl of KOR)
    it(`${fajl}: A2Button, nem a regi Button`, () => {
      const forras = readFileSync(
        join(__dirname, "..", "..", "..", fajl),
        "utf-8",
      )
      expect(forras).toContain(
        'import { A2Button as Button } from "@modules/common/components/a2-button"',
      )
      const uiImport = forras.match(
        /import \{([^}]*)\} from "@modules\/common\/components\/ui"/,
      )?.[1]
      expect(uiImport ?? "").not.toMatch(/\bButton\b/)
    })
})
