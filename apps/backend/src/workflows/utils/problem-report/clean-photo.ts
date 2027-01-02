import sharp from "sharp"

import type { PhotoType } from "./rules"

/** The longest side of the stored picture: a defect is still visible, and the encoder needs far less memory. */
export const MAX_PHOTO_SIDE = 4000

/*
  ONE PICTURE AT A TIME in this process: decoding takes hundreds of megabytes for a file of a few hundred kilobytes, and several
  uploads at once would add up. The others wait for their turn.
*/
let queue: Promise<unknown> = Promise.resolve()
const oneAtATime = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work)
  queue = next.catch(() => undefined)
  return next
}

/** The largest picture that is decoded: above a 50 megapixel phone photo, far below what would fill the memory. */
export const MAX_PHOTO_PIXELS = 64_000_000

/**
 * THE PICTURE, AND NOTHING ELSE THE FILE CARRIED. An uploaded photo is decoded and written again before it is stored: the camera's
 * turn is applied to the pixels first, a side over `MAX_PHOTO_SIDE` is made smaller, then no metadata is copied over (sharp's
 * default). Null when the bytes do not decode into a picture, or it is larger than `maxPixels`.
 */
export const cleanPhoto = (bytes: Buffer, type: PhotoType, maxPixels = MAX_PHOTO_PIXELS): Promise<Buffer | null> =>
  oneAtATime(async () => {
    try {
      const picture = sharp(bytes, { limitInputPixels: maxPixels, failOn: "error" })
        .rotate()
        .resize({ width: MAX_PHOTO_SIDE, height: MAX_PHOTO_SIDE, fit: "inside", withoutEnlargement: true })
      return await (type.ext === "jpg" ? picture.jpeg({ quality: 90 }) : picture.png()).toBuffer()
    } catch {
      return null
    }
  })
