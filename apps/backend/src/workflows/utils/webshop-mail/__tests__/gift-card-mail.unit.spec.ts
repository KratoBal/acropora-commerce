import {
  giftCardUntil,
  renderGiftCardCodeMail,
  renderGiftCardDeliveredMail,
  renderGiftCardPurchasedMail,
} from "../gift-card-mail"

/*
  THE GIFT CARD'S MAILS (card fc2b3d19, S2). MI PIROSÍT: a dátum nem a bolt naptárában áll (UTC-ben egy nappal korábban), vagy
  rossz raggal ("12.-ig"); a vevő és a címzett szövege HTML-ként fut le; a kód nem látszik a kódlevélben.
*/

const EXPIRES = new Date("2027-12-12T23:30:00.000Z") // already 13 December in Budapest

describe("the gift card mails", () => {
  it("the expiry is the shop's calendar day, with the suffix after the number", () => {
    expect(giftCardUntil(EXPIRES)).toBe("2027. december 13-ig")
  })

  it("the code mail: the amount, from whom, the text, the code, until when, where", () => {
    const mail = renderGiftCardCodeMail({
      amount: 10_000,
      code: "7K3M-QX9P-2ZRT-H4BW",
      message: "Boldog <b>karácsonyt</b>!",
      from_name: "Anna & Béla",
      to_self: false,
      expires_at: EXPIRES,
      shop_url: "https://shop.acropora.hu",
    })
    expect(mail.subject).toBe("Ajándékkártyát kaptál")
    expect(mail.text).toContain("10 000 Ft értékű ajándékkártya, tőle: Anna & Béla.")
    expect(mail.text).toContain("Boldog <b>karácsonyt</b>!")
    expect(mail.text).toContain("A kód: 7K3M-QX9P-2ZRT-H4BW")
    expect(mail.text).toContain("Felhasználható 2027. december 13-ig")
    expect(mail.text).toContain("https://shop.acropora.hu")
    expect(mail.html).toContain("7K3M-QX9P-2ZRT-H4BW")
    expect(mail.html).toContain("Boldog &lt;b&gt;karácsonyt&lt;/b&gt;!")
    expect(mail.html).toContain("Anna &amp; Béla")
    expect(mail.html).not.toContain("<b>karácsonyt</b>")
  })

  it("the code mail to oneself, without a from, a text or a shop address", () => {
    const mail = renderGiftCardCodeMail({
      amount: 5_000,
      code: "AAAA-BBBB-CCCC-DDDD",
      message: "  ",
      from_name: "",
      to_self: true,
      expires_at: EXPIRES,
      shop_url: null,
    })
    expect(mail.subject).toBe("Az ajándékkártyád")
    expect(mail.text).toContain("5 000 Ft értékű ajándékkártya.")
    expect(mail.text).not.toContain("tőle")
    expect(mail.text).toContain("A webshopban a pénztárnál")
  })

  it("the buyer's confirmation: for whom and when, in the shop's clock", () => {
    const mail = renderGiftCardPurchasedMail({
      display_id: 501,
      amount: 20_000,
      recipient_email: "cimzett@example.test",
      to_self: false,
      send_at: new Date("2026-12-24T07:00:00.000Z"),
      expires_at: EXPIRES,
    })
    expect(mail.subject).toBe("Megvetted az ajándékkártyát (#501)")
    expect(mail.text).toContain("2026. december 24. 08:00 órakor")
    expect(mail.text).toContain("a(z) cimzett@example.test címre")
    expect(mail.text).toContain("2027. december 13-ig")
    const now = renderGiftCardPurchasedMail({
      display_id: null,
      amount: 20_000,
      recipient_email: null,
      to_self: true,
      send_at: null,
      expires_at: EXPIRES,
    })
    expect(now.subject).toBe("Megvetted az ajándékkártyát")
    expect(now.text).toContain("most, néhány percen belül")
    expect(now.text).toContain("neked, erre a címre")
  })

  it("the buyer's notice names the recipient, escaped in the HTML", () => {
    const mail = renderGiftCardDeliveredMail({ display_id: 501, amount: 20_000, recipient_email: "a<b@example.test" })
    expect(mail.text).toContain("a(z) a<b@example.test címre")
    expect(mail.html).toContain("a&lt;b@example.test")
  })
})

describe("the code mail's picture (S3)", () => {
  const base = { amount: 5_000, code: "AAAA-BBBB-CCCC-DDDD", message: "", from_name: "", to_self: false, expires_at: EXPIRES, shop_url: null }
  it("an https picture, escaped, above the text; none without one or on http", () => {
    expect(renderGiftCardCodeMail({ ...base, image_url: 'https://x.hu/a.png?b="c"' }).html).toContain(
      '<img src="https://x.hu/a.png?b=&quot;c&quot;" alt="" width="480"'
    )
    expect(renderGiftCardCodeMail({ ...base, image_url: null }).html).not.toContain("<img")
    expect(renderGiftCardCodeMail({ ...base, image_url: "http://x.hu/a.png" }).html).not.toContain("<img")
    expect(renderGiftCardCodeMail(base).html).not.toContain("<img")
  })
})
