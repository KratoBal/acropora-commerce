import middlewares from "../../../middlewares"
import { AdminPutGiftCardDesigns } from "../validators"
import { designImageAddress } from "../../../../workflows/utils/gift-card-purchase-operations"
import { designOffered } from "../../../../workflows/utils/gift-card-purchase"

/*
  THE GIFT CARD DESIGNS AS THE OS WRITES THEM (card fc2b3d19, S3). MI PIROSÍT: hétnél több vagy kétszer szereplő slug átmegy; egy slug,
  ami egy vásárlás design_id-je nem lehetne; egy kép http-n, javascript:-tal, vagy protokoll-relatív úton; egy ismeretlen mező; az
  útvonal validálás nélkül; egy http kép a levélbe kerül, vagy egy bolti út a kirakat címe nélkül.
*/
const design = (slug: string, over: Record<string, unknown> = {}) => ({
  slug,
  name_hu: "Karácsony",
  name_en: "Christmas",
  image_url: "https://shop.acropora.hu/images/karacsony.png",
  ...over,
})
const ok = (body: unknown) => AdminPutGiftCardDesigns.safeParse(body).success

describe("PUT /admin/gift-card-designs body", () => {
  it("six designs pass, a seventh or a slug twice does not", () => {
    const six = ["a", "b", "c", "d", "e", "f"].map((s) => design(s))
    expect(ok({ designs: six })).toBe(true)
    expect(ok({ designs: [...six, design("g")] })).toBe(false)
    expect(ok({ designs: [design("a"), design("a")] })).toBe(false)
    expect(ok({ designs: [] })).toBe(true)
  })

  it("the slug is a purchase's design_id shape", () => {
    expect(ok({ designs: [design("karacsony-2026")] })).toBe(true)
    for (const bad of ["Karacsony", "-a", "a b", "a".repeat(41), ""]) expect(ok({ designs: [design(bad)] })).toBe(false)
  })

  it("the picture: https or one shop path; no http, no script, no protocol-relative way out", () => {
    expect(ok({ designs: [design("a", { image_url: "/images/a.png" })] })).toBe(true)
    expect(ok({ designs: [design("a", { image_url: null })] })).toBe(true)
    for (const bad of ["http://x.hu/a.png", "javascript:alert(1)", "//evil.example/a.png", "/\\\\evil.example", "data:image/png;base64,AA"])
      expect(ok({ designs: [design("a", { image_url: bad })] })).toBe(false)
  })

  it("names: both, 1 to 40 characters; nothing else in the body", () => {
    expect(ok({ designs: [design("a", { name_hu: " " })] })).toBe(false)
    expect(ok({ designs: [design("a", { name_en: "x".repeat(41) })] })).toBe(false)
    expect(ok({ designs: [design("a", { extra: 1 })] })).toBe(false)
    expect(ok({ designs: [], extra: 1 })).toBe(false)
  })

  it("the route validates its body", () => {
    // `method` (as the home page's entry) or `methods`: Medusa takes either
    const route = (middlewares.routes ?? []).find((r) => {
      const m = r as { method?: string; methods?: string[] }
      return r.matcher === "/admin/gift-card-designs" && (m.method === "PUT" || (m.methods ?? []).includes("PUT"))
    })
    expect(route?.middlewares?.length).toBe(1)
  })
})

describe("the design in a purchase and in its mail", () => {
  it("offered: an active one; with none written, any well-formed design, but only where the trial designs stand", () => {
    for (const trial of [true, false]) {
      expect(designOffered("korall", ["korall", "zatony"], trial)).toBe(true)
      expect(designOffered("unnepi", ["korall", "zatony"], trial)).toBe(false)
      expect(designOffered("korall", [], trial)).toBe(trial)
    }
  })

  it("the mail's picture: https as it is, a shop path on the storefront, anything else none", () => {
    expect(designImageAddress("https://cdn.example/a.png", null)).toBe("https://cdn.example/a.png")
    expect(designImageAddress("/images/a.png", "https://shop.acropora.hu")).toBe("https://shop.acropora.hu/images/a.png")
    expect(designImageAddress("/images/a.png", null)).toBeNull()
    expect(designImageAddress("http://x.hu/a.png", "https://shop.acropora.hu")).toBeNull()
    expect(designImageAddress("//evil.example/a.png", "https://shop.acropora.hu")).toBeNull()
    expect(designImageAddress(null, "https://shop.acropora.hu")).toBeNull()
  })
})
