import { GET } from "../route"

const ENV = { ...process.env }
afterAll(() => {
  process.env = ENV
})

const answer = async (key: string | undefined, live: string | undefined, designs: { slug: string }[]) => {
  if (key === undefined) delete process.env.STRIPE_API_KEY
  else process.env.STRIPE_API_KEY = key
  if (live === undefined) delete process.env.ACROPORA_GIFT_CARD_LIVE
  else process.env.ACROPORA_GIFT_CARD_LIVE = live
  let sent: any
  await GET({ scope: { resolve: () => ({ listGiftCardDesigns: async () => designs }) } } as never, { json: (b: unknown) => (sent = b) } as never)
  return sent
}

/*
  GET /store/gift-card-designs: `on_sale` (card 7d973b2c). WHAT TURNS THIS RED: the page told a card can be bought while its money could not be
  captured, or with a live key and no design; the test shop told it cannot; the designs left out or changed.
*/
describe("GET /store/gift-card-designs", () => {
  const written = [{ slug: "korall" }]

  it.each([
    ["the test shop, no design", "sk_test_abc", undefined, [], true],
    ["the test shop, a design", "sk_test_abc", undefined, written, true],
    ["live, the switch off, a design", "sk_live_abc", undefined, written, false],
    ["live, the switch off, no design", "sk_live_abc", undefined, [], false],
    ["live, the switch on, no design", "sk_live_abc", "on", [], false],
    ["live, the switch on, a design", "sk_live_abc", "on", written, true],
    ["no Stripe key at all", undefined, undefined, written, false],
  ])("%s", async (_name, key, live, designs, on_sale) => {
    expect(await answer(key, live, designs)).toEqual({ designs, on_sale })
  })
})
