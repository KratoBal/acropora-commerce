/*
  RED IF: a second picture is decoded while the first is still being written, or a failed one stops the ones waiting behind it.
*/
const started: Array<{ done: (value: Buffer) => void; fail: (reason: Error) => void }> = []
jest.mock("sharp", () => () => {
  const pipeline = {
    rotate: () => pipeline,
    resize: () => pipeline,
    jpeg: () => pipeline,
    png: () => pipeline,
    toBuffer: () => new Promise<Buffer>((done, fail) => started.push({ done, fail })),
  }
  return pipeline
})

import { cleanPhoto } from "../clean-photo"

const JPG = { ext: "jpg", mime: "image/jpeg" } as const
const settle = () => new Promise((resolve) => setImmediate(resolve))

describe("cleanPhoto, one at a time", () => {
  it("the next starts when the one before has finished, and after one that failed too", async () => {
    const first = cleanPhoto(Buffer.from("a"), JPG)
    const second = cleanPhoto(Buffer.from("b"), JPG)
    const third = cleanPhoto(Buffer.from("c"), JPG)
    await settle()
    expect(started).toHaveLength(1)

    started[0]!.fail(new Error("not a picture"))
    expect(await first).toBeNull()
    await settle()
    expect(started).toHaveLength(2)

    started[1]!.done(Buffer.from("B"))
    expect(await second).toEqual(Buffer.from("B"))
    await settle()
    expect(started).toHaveLength(3)

    started[2]!.done(Buffer.from("C"))
    expect(await third).toEqual(Buffer.from("C"))
  })
})
