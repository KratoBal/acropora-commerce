import sharp from "sharp"

import type { PhotoType } from "./rules"

/** The largest picture that is decoded: above a 50 megapixel phone photo, far below what would fill the memory. */
export const MAX_PHOTO_PIXELS = 64_000_000

/**
 * THE PICTURE, AND NOTHING ELSE THE FILE CARRIED. An uploaded photo is decoded and written again before it is stored: the camera's
 * turn is applied to the pixels first, then no metadata is copied over (sharp's default). Null when the bytes do not decode into a
 * picture, or it is larger than `maxPixels`.
 */
export const cleanPhoto = async (bytes: Buffer, type: PhotoType, maxPixels = MAX_PHOTO_PIXELS): Promise<Buffer | null> => {
  try {
    const picture = sharp(bytes, { limitInputPixels: maxPixels, failOn: "error" }).rotate()
    return await (type.ext === "jpg" ? picture.jpeg({ quality: 90 }) : picture.png()).toBuffer()
  } catch {
    return null
  }
}
