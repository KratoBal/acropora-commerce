/**
 * A DOM-ÁLLÍTÁSOK. E nélkül a `toBeDisabled` és társai nem léteznek, és a
 * hiányuk NEM néma: a futás elhasal. Ez a jó irány -- egy hiányzó állítás-készlet
 * ne úgy nézzen ki, mintha az állítás teljesült volna.
 */
import "@testing-library/jest-dom/vitest"
import { vi } from "vitest"

/**
 * AZ OS-BEN ÁTÍRT VEVŐI SZÖVEGEK (kártya 7bfca4eb) A TESZTEKBEN ÜRESEK: a szerver-komponensek `vevoiForditas`-a a boltot kérdezné
 * (és a `cookies.ts` `server-only`, jsdom alatt nem töltődik be). Felülírás nélkül minden lap a szótár szövegét mutatja, vagyis
 * ugyanazt, amit eddig. A felülírás útját a saját specjei mérik (`vevoi-forditas.spec.ts`, `vevoi-szovegek.spec.ts`), ott
 * `vi.unmock` vagy `vi.mocked(vevoiSzovegek).mockResolvedValue` áll.
 */
vi.mock("@lib/data/vevoi-szovegek", () => ({
  vevoiSzovegek: vi.fn(async () => ({})),
}))

/**
 * THE LOYALTY POINTS IN THE TESTS: nobody is signed in, so no page asks the shop for them (the module reaches the `server-only` cookies, which
 * jsdom does not load). Its own spec turns this off with `vi.unmock`; the points block's spec gives its own stand-in.
 */
vi.mock("@lib/data/husegpont", () => ({
  pontAllapot: vi.fn(async () => null),
  pontVendegnek: vi.fn(async () => false),
  pontEgyenleg: vi.fn(async () => null),
  pontBevalt: vi.fn(),
  pontLevesz: vi.fn(),
}))
