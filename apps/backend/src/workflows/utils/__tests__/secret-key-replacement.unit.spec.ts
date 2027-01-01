import { nextSecretKeyOf } from "../secret-key-replacement"

const NEXT = `sk_abc***def:${"1".repeat(32)}:${"a".repeat(128)}`
const KEY = "sk_" + "0123456789abcdef".repeat(4)
const read = (value?: string) => nextSecretKeyOf({ SECRET_KEY_NEXT: value } as never)

/*
  WHAT IS ASKED. RED when: nothing set is taken for something; a mistyped value passes for "nothing to do" (then the old keys live on, and
  nobody hears of it); a key pasted by mistake is taken, or repeated in the log.
*/
describe("nextSecretKeyOf", () => {
  it("nothing set is nothing asked; the stored form is read", () => {
    expect([read(), read("  ")]).toEqual([null, null])
    expect(read(` ${NEXT} `)).toEqual({ redacted: "sk_abc***def", salt: "1".repeat(32), token: "a".repeat(128) })
  })
  it.each([KEY, NEXT.slice(0, -1), `${NEXT}0`, `${KEY}:${"1".repeat(32)}:${"a".repeat(128)}`, "true"])("refuses anything else, without repeating it", (value) => {
    let said = ""
    try {
      read(value)
    } catch (error) {
      said = (error as Error).message
    }
    expect(said).toMatch(/SECRET_KEY_NEXT/)
    expect(said).not.toContain(value)
  })
})
