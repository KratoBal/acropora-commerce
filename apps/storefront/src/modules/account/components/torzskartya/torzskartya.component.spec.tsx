import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"

import { translator } from "@lib/i18n/dictionary"

import { Torzskartya } from "./torzskartya"

afterEach(cleanup)

const APPLE = "https://os.example/api/public/loyalty-wallet/apple/t1"
const GOOGLE = "https://os.example/api/public/loyalty-wallet/google/t2"
const kartya = { status: "card", apple: APPLE, google: GOOGLE } as const

/**
 * A TORZSKARTYA SZAKASZ A FIOKBAN (card cbbf69e9; acrobot 73939: a neve Torzskartya). MI PIROSIT: ha iPhone-on a Google gomb (vagy Androidon az Apple) is latszana; ha asztalon nem mindketto latszana a "telefonon kell" mondattal;
 * ha a gomb nem a kapott linkre mutatna; ha a "nincs kartya" vagy a "nem elerheto" allapot hibakent, gomb nelkul ne mondana egy mondatot; ha a nincs-beallitott-platform (null link) gombot rajzolna.
 */
describe("Torzskartya", () => {
  it("an iPhone gets the Apple button only, with the link it was given", () => {
    render(<Torzskartya allapot={kartya} platform="ios" t={translator("hu")} />)
    expect(screen.getByTestId("torzskartya-apple").getAttribute("href")).toBe(
      APPLE,
    )
    expect(screen.queryByTestId("torzskartya-google")).toBeNull()
    expect(screen.queryByTestId("torzskartya-telefonon")).toBeNull()
    expect(screen.getByTestId("torzskartya-apple").textContent).toBe(
      "Hozzáadás az Apple Wallethez",
    )
  })

  it("an Android phone gets the Google button only", () => {
    render(
      <Torzskartya allapot={kartya} platform="android" t={translator("hu")} />,
    )
    expect(screen.getByTestId("torzskartya-google").getAttribute("href")).toBe(
      GOOGLE,
    )
    expect(screen.queryByTestId("torzskartya-apple")).toBeNull()
    expect(screen.getByTestId("torzskartya-google").textContent).toBe(
      "Mentés a Google Walletbe",
    )
  })

  it("a desktop gets both, and the sentence that the button is for the phone", () => {
    render(<Torzskartya allapot={kartya} platform="mas" t={translator("hu")} />)
    expect(screen.getByTestId("torzskartya-apple")).toBeTruthy()
    expect(screen.getByTestId("torzskartya-google")).toBeTruthy()
    expect(screen.getByTestId("torzskartya-telefonon").textContent).toContain(
      "a telefonodon",
    )
  })

  it("a platform that is not set up has no button; none left is the unavailable sentence", () => {
    render(
      <Torzskartya
        allapot={{ status: "card", apple: null, google: GOOGLE }}
        platform="mas"
        t={translator("hu")}
      />,
    )
    expect(screen.queryByTestId("torzskartya-apple")).toBeNull()
    expect(screen.getByTestId("torzskartya-google")).toBeTruthy()
    cleanup()
    render(
      <Torzskartya
        allapot={{ status: "card", apple: APPLE, google: null }}
        platform="android"
        t={translator("hu")}
      />,
    )
    expect(screen.queryByTestId("torzskartya-google")).toBeNull()
    expect(screen.getByTestId("torzskartya-uzenet").textContent).toBe(
      "A kártya most nem érhető el. Próbáld újra később.",
    )
  })

  it("no card is one sentence, not an error and not a button", () => {
    render(
      <Torzskartya
        allapot={{ status: "none" }}
        platform="ios"
        t={translator("hu")}
      />,
    )
    expect(
      screen.getByTestId("torzskartya-szakasz").querySelector("h2")!
        .textContent,
    ).toBe("Törzskártya")
    expect(screen.getByTestId("torzskartya-uzenet").textContent).toBe(
      "Még nincs törzskártyád. Ez nem hiba: kérd a boltban.",
    )
    expect(screen.queryByTestId("torzskartya-apple")).toBeNull()
  })

  it("unavailable is its own sentence", () => {
    render(
      <Torzskartya
        allapot={{ status: "unavailable" }}
        platform="mas"
        t={translator("hu")}
      />,
    )
    expect(screen.getByTestId("torzskartya-uzenet").textContent).toBe(
      "A kártya most nem érhető el. Próbáld újra később.",
    )
    expect(screen.queryByTestId("torzskartya-telefonon")).toBeNull()
  })

  it("speaks English on the English route", () => {
    render(
      <Torzskartya
        allapot={{ status: "none" }}
        platform="ios"
        t={translator("en")}
      />,
    )
    expect(
      screen.getByTestId("torzskartya-szakasz").querySelector("h2")!
        .textContent,
    ).toBe("Loyalty card")
    expect(screen.getByTestId("torzskartya-uzenet").textContent).toContain(
      "ask for one in the shop",
    )
  })

  it("with the official badge, Google's link is the badge image (alt = the button text), 44 px or more; Apple stays the text button", () => {
    render(
      <Torzskartya
        allapot={kartya}
        platform="mas"
        t={translator("hu")}
        googleJelveny={{
          src: "/images/wallet/g.svg",
          szelesseg: 251,
          magassag: 55,
        }}
      />,
    )
    const g = screen.getByTestId("torzskartya-google")
    expect(g.getAttribute("href")).toBe(GOOGLE)
    const kep = g.querySelector("img")!
    expect(kep.getAttribute("src")).toBe("/images/wallet/g.svg")
    expect(kep.getAttribute("alt")).toBe("Mentés a Google Walletbe")
    expect(Number(kep.getAttribute("height"))).toBeGreaterThanOrEqual(44)
    expect(g.textContent).toBe("")
    expect(screen.getByTestId("torzskartya-apple").textContent).toBe(
      "Hozzáadás az Apple Wallethez",
    )
  })

  it("without a badge for the language, Google keeps the text button", () => {
    render(
      <Torzskartya
        allapot={kartya}
        platform="android"
        t={translator("en")}
        googleJelveny={null}
      />,
    )
    expect(screen.getByTestId("torzskartya-google").textContent).toBe(
      "Save to Google Wallet",
    )
    expect(
      screen.getByTestId("torzskartya-google").querySelector("img"),
    ).toBeNull()
  })

  it("the page hands each language its own official badge, with the file's real size (a wrong width would stretch it)", async () => {
    const { readFileSync } = await import("node:fs")
    const { join } = await import("node:path")
    const kod = readFileSync(join(__dirname, "index.tsx"), "utf-8")
    for (const [nyelv, fajl, szelesseg] of [
      ["hu", "hu_add_to_google_wallet_add-wallet-badge.svg", 251],
      ["en", "enUS_add_to_google_wallet_add-wallet-badge.svg", 199],
    ] as const) {
      const svg = readFileSync(
        join(__dirname, "../../../../../public/images/wallet", fajl),
        "utf-8",
      )
      expect(svg).toContain(`width="${szelesseg}" height="55"`)
      expect(kod).toContain(`/images/wallet/${fajl}`)
      expect(kod).toMatch(
        new RegExp(`${nyelv}: \\{[^}]*szelesseg: ${szelesseg}`),
      )
    }
    // no script, no link, no event handler in the vendor's file
    for (const fajl of [
      "hu_add_to_google_wallet_add-wallet-badge.svg",
      "enUS_add_to_google_wallet_add-wallet-badge.svg",
    ]) {
      const svg = readFileSync(
        join(__dirname, "../../../../../public/images/wallet", fajl),
        "utf-8",
      )
      expect(svg).not.toMatch(/<script|foreignObject|href=|\son[a-z]+=/i)
    }
  })

  /**
   * A SZAKASZ FINOMITASA (picasso 76812, acrobot 76848, 2026-12-21). MI PIROSIT: ha a ket jelveny kozott a rés 16 px-nel kisebb; ha egy
   * gombos nezeten (iPhone, Android) a "melyik a megfelelo gomb" mondat all; ha az asztali ketgombos nezet mondata megvaltozik; ha a
   * szoveg szine nem a `--muted` (5,48:1 a feher alapon, a korabbi #6b7885 4,4:1 volt); ha a Google jelveny linkje nem legalabb 44 px.
   */
  describe("a szakasz finomítása", () => {
    const ket = () => (
      <Torzskartya
        allapot={kartya}
        platform="mas"
        t={translator("hu")}
        googleJelveny={{
          src: "/images/wallet/g.svg",
          szelesseg: 251,
          magassag: 55,
        }}
      />
    )

    it("a két jelvény között legalább 16 px (gap-4) a rés", () => {
      render(ket())
      const sor = screen.getByTestId("torzskartya-google").parentElement!
      expect(sor.className).toContain("gap-4")
      expect(sor.className).not.toMatch(/\bgap-[0-3]\b/)
    })

    it("egy gombos nézeten a mondat a gombra mutat, nem a 'megfelelő' gombra", () => {
      for (const platform of ["ios", "android"] as const) {
        const { container, unmount } = render(
          <Torzskartya
            allapot={kartya}
            platform={platform}
            t={translator("hu")}
            googleJelveny={{
              src: "/images/wallet/g.svg",
              szelesseg: 251,
              magassag: 55,
            }}
          />,
        )
        const szoveg = container.textContent ?? ""
        expect(szoveg, platform).toContain(
          "kattints a gombra, és a kártya a telefonod Walletjébe kerül",
        )
        expect(szoveg, platform).not.toContain("megfelelő gombra")
        unmount()
      }
    })

    it("az asztali (két gombos) nézeten a mai mondat marad", () => {
      const { container } = render(ket())
      expect(container.textContent).toContain(
        "kattints a telefonodnak megfelelő gombra",
      )
    })

    it("a szövegek --muted színűek, és a Google jelvény linkje legalább 44 px magas", () => {
      const { container } = render(ket())
      const bekezdesek = container.querySelectorAll("p")
      expect(bekezdesek.length).toBeGreaterThanOrEqual(2)
      for (const p of Array.from(bekezdesek))
        expect(p.className).toContain("text-[color:var(--muted)]")
      expect(screen.getByTestId("torzskartya-google").className).toContain(
        "min-h-[44px]",
      )
    })
  })
})
