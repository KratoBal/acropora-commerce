import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, it } from "vitest"

const SRC = join(__dirname, "../..")
const forrasok = (dir: string): string[] =>
  readdirSync(dir).flatMap((nev) => {
    const ut = join(dir, nev)
    if (statSync(ut).isDirectory()) return forrasok(ut)
    return /\.(ts|tsx)$/.test(nev) && !/\.(spec|test)\.tsx?$/.test(nev)
      ? [ut]
      : []
  })
const olvas = (relativ: string) => readFileSync(join(SRC, relativ), "utf-8")

/**
 * AZ E-KERESKEDELMI MEROESEMENYEK SZERKEZETE (dc8cabd2 folytatasa; acrobot 71656: "a hozzajarulas nelkul egy hivas sem megy ki"). A viselkedest a `merokodok.component.spec.tsx` meri; ez a szerkezetet rogziti, ami
 * nelkul a viselkedes-teszt hamis biztonsagot adna: MI PIROSIT: ha barmilyen MASIK fajl (oldal, gomb) kozvetlenul hivna a gtag-ot vagy az fbq-t (a hozzajarulasi kapu kikerulese); ha a termeklap, a penztar es a
 * visszaigazolo oldal kibocsatoja kimaradna; ha a penztar valamelyik agabol hianyozna; ha a visszaigazolo oldal nem a rendelesek esemenyet adna (a masodik rendelest is).
 */
describe("a mero-hivasok egyetlen helye", () => {
  it("only modules/suti/merokodok.tsx calls gtag or fbq", () => {
    const vetkesek = forrasok(SRC)
      .filter(
        (f) => relative(SRC, f) !== join("modules", "suti", "merokodok.tsx"),
      )
      .filter((f) => /\.(?:gtag|fbq)\??\.?\(/.test(readFileSync(f, "utf-8")))
      .map((f) => relative(SRC, f))
    expect(vetkesek).toEqual([])
  })
})

describe("a kibocsatok az oldalakon", () => {
  it("the product page body says view_item through MerokodTermekNezet", () => {
    const forras = olvas("modules/products/templates/termek-lap-torzs.tsx")
    expect(forras).toMatch(
      /<MerokodTermekNezet\s+esemeny=\{termekEsemeny\(\s*"view_item"/,
    )
  })

  it("both branches of the checkout page say begin_checkout for the cart", () => {
    const forras = olvas("app/[countryCode]/(checkout)/checkout/page.tsx")
    expect(
      forras.match(
        /<MerokodPenztar esemeny=\{penztarEsemeny\} kosar=\{cart\.id\} \/>/g,
      ),
    ).toHaveLength(2)
    expect(forras).toMatch(/const penztarEsemeny = kosarEsemeny\(cart\.items\)/)
  })

  it("the cart page says begin_checkout when its link to the checkout is pressed", () => {
    expect(olvas("app/[countryCode]/(main)/cart/page.tsx")).toMatch(
      /<MerokodPenztarIndulas\s+esemeny=\{kosarEsemeny\(cart\.items\)\}\s+kosar=\{cart\.id\}/,
    )
  })

  it("the confirmation page says the purchase of the order, and of its pair when there is one", () => {
    const forras = olvas(
      "app/[countryCode]/(main)/order/[id]/confirmed/page.tsx",
    )
    expect(forras).toMatch(
      /<MerokodVasarlas esemeny=\{rendelesEsemeny\(order\)\} \/>/,
    )
    expect(forras).toMatch(
      /<MerokodVasarlas esemeny=\{rendelesEsemeny\(parRendeles\)\} \/>/,
    )
  })

  it("the add-to-cart events are built where the buttons are, from the shop's data (all four paths)", () => {
    for (const [fajl, minta] of [
      [
        "modules/products/components/product-actions/index.tsx",
        /termekEsemeny\(\s*"add_to_cart"/,
      ],
      [
        "modules/products/components/vasarlas/allapot.tsx",
        /termekEsemeny\(\s*"add_to_cart"/,
      ],
      [
        "modules/categories/templates/commerce/termek-kartya.tsx",
        /esemeny=\{termekEsemeny\(\s*"add_to_cart"/,
      ],
      [
        "modules/products/components/related-products/a2-kartya.tsx",
        /esemeny=\{termekEsemeny\(\s*"add_to_cart"/,
      ],
    ] as const)
      expect([fajl, minta.test(olvas(fajl))]).toEqual([fajl, true])
  })
})
