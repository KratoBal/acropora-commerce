import sharp from "sharp"

import { cleanPhoto, MAX_PHOTO_SIDE } from "../clean-photo"

/*
  RED IF: anything the camera wrote into the file survives; a turned photo is stored lying on its side; bytes that are no picture
  are stored; the pixel limit is not applied.
*/
const JPG = { ext: "jpg", mime: "image/jpeg" } as const
const PNG = { ext: "png", mime: "image/png" } as const

const source = () =>
  sharp({ create: { width: 4, height: 2, channels: 3, background: "#ff0000" } })
    .withExif({ IFD0: { Copyright: "marker" } })
    .withMetadata({ orientation: 6 })

describe("cleanPhoto", () => {
  it.each([
    ["jpeg", JPG, () => source().jpeg().toBuffer()],
    ["png", PNG, () => source().png().toBuffer()],
  ] as const)("%s: no metadata left, the turn is applied to the pixels", async (format, type, make) => {
    const before = await make()
    const input = await sharp(before).metadata()
    // the input really carries what must disappear
    expect(input.exif).toBeDefined()
    expect(input.orientation).toBe(6)

    const after = await sharp((await cleanPhoto(before, type)) as Buffer).metadata()
    expect(after.format).toBe(format)
    expect(after.exif).toBeUndefined()
    expect(after.xmp).toBeUndefined()
    expect(after.orientation).toBeUndefined()
    expect([after.width, after.height]).toEqual([2, 4])
  })

  it("bytes that only start like a picture are refused", async () => {
    expect(await cleanPhoto(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1]), JPG)).toBeNull()
  })

  it("a long side is made smaller, the shape kept; a small picture is not enlarged", async () => {
    const wide = await sharp({ create: { width: 5000, height: 10, channels: 3, background: "#00ff00" } }).png().toBuffer()
    const after = await sharp((await cleanPhoto(wide, PNG)) as Buffer).metadata()
    expect([after.width, after.height]).toEqual([MAX_PHOTO_SIDE, 8])
  })

  it("a picture over the pixel limit is refused", async () => {
    expect(await cleanPhoto(await source().png().toBuffer(), PNG, 7)).toBeNull()
  })
})
