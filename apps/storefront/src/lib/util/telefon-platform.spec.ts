import { describe, expect, it } from "vitest"

import { telefonPlatform } from "./telefon-platform"

/** A TELEFON PLATFORMJA (card cbbf69e9). MI PIROSIT: ha az iPhone Androidnak (vagy fordítva) latszana; ha a hianyzo vagy ismeretlen azonosito nem "mas" (mindket gomb) lenne. */
describe("telefonPlatform", () => {
  it("recognises an iPhone and an Android phone", () => {
    expect(
      telefonPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("ios")
    expect(
      telefonPlatform(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0 Mobile Safari/537.36",
      ),
    ).toBe("android")
  })

  it("everything else (desktop, iPad as a Mac, unknown, missing) is 'mas'", () => {
    for (const ua of [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0 Safari/537.36",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
      "curl/8.0",
      "",
      null,
      undefined,
    ])
      expect(telefonPlatform(ua)).toBe("mas")
  })
})
