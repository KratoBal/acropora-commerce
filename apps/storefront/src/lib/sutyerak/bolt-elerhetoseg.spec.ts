import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { expect, it } from "vitest"

import { CEG } from "../ceg"

/**
 * SUTYERAK A LABLEC ADATAIT MONDJA (kartya 99a83bee). A bolt hattere nem importalhat a kirakatbol, ezert generalt masolatot kap. MI PIROSIT: valaki atirja a lablecet
 * (`lib/ceg.ts`), es nem generalja ujra, tehat Sutyerak a regi nyitvatartast mondana.
 *
 * UJRAGENERALAS: `BOLT_ELERHETOSEG_IRAS=1 npx vitest run src/lib/sutyerak/bolt-elerhetoseg.spec.ts` (az apps/storefront-bol).
 */
const BACKEND = join(
  __dirname,
  "../../../../backend/src/workflows/utils/sutyerak/shop-contact.generated.ts",
)

it("a hatter masolata a lablecbol generalt", () => {
  const most = [
    "// GENERATED, do not edit by hand: the storefront footer's data (apps/storefront/src/lib/ceg.ts).",
    "// Regenerate: BOLT_ELERHETOSEG_IRAS=1 npx vitest run src/lib/sutyerak/bolt-elerhetoseg.spec.ts (in apps/storefront).",
    `export const SHOP_CONTACT = ${JSON.stringify(
      {
        address: CEG.cim,
        phone: CEG.telefon,
        email: CEG.email,
        openingHours: CEG.nyitvatartas,
      },
      null,
      2,
    )} as const`,
    "",
  ].join("\n")
  if (process.env.BOLT_ELERHETOSEG_IRAS === "1") writeFileSync(BACKEND, most)
  expect(readFileSync(BACKEND, "utf8")).toBe(most)
})
