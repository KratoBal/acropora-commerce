import sharp from "sharp"

/**
 * A BLOG IMAGE, CHECKED BY ITS BYTES AND STORED IN A SAFE FORM (task t-20261205-blog-atkoltozes, slice A; card d99794b8).
 *
 * The same rules as the OS's article and prize images (acropora-os `apps/api/src/common/image-inspect.ts`, `reencodeAll`), because these
 * images become public and year-cached on the test storefront:
 * - THE KIND COMES FROM THE CONTENT, NOT THE NAME OR THE SERVER'S HEADER: `sharp` reads the real format. SVG is not taken: it is text that can
 *   carry script.
 * - EVERY FORMAT IS RE-ENCODED, so no metadata survives: a JPEG's EXIF can carry the place it was taken (GPS), and a PNG's eXIf chunk and a
 *   WebP's EXIF block can as well. A JPEG is also turned by its orientation flag (`rotate()`), which the dropped EXIF would otherwise lose.
 *   PNG, WebP (lossless) and GIF keep their pixels, transparency and animation.
 * - THE SIZE IS CAPPED TWICE: the bytes, and the larger edge (a small file can still unpack to a huge canvas).
 *
 * A pure function: no network, no store. It throws an `ImageRejected` with a short reason code and a sentence.
 */
export type ImageFormat = "png" | "jpeg" | "gif" | "webp"

export const BLOG_IMAGE_LIMITS = {
  maxBytes: 15 * 1024 * 1024,
  maxEdge: 8000,
  formats: ["png", "jpeg", "gif", "webp"] as readonly ImageFormat[],
}

const CONTENT_TYPES: Record<ImageFormat, string> = {
  png: "image/png",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
}

const EXTENSIONS: Record<ImageFormat, string> = { png: "png", jpeg: "jpg", gif: "gif", webp: "webp" }

export class ImageRejected extends Error {
  constructor(
    readonly reason: "EMPTY" | "TOO_LARGE" | "NOT_AN_IMAGE" | "FORMAT" | "NO_SIZE" | "TOO_WIDE",
    message: string,
  ) {
    super(message)
    this.name = "ImageRejected"
  }
}

export interface InspectedImage {
  readonly format: ImageFormat
  readonly contentType: string
  readonly extension: string
  readonly width: number
  readonly height: number
  readonly bytes: Buffer
}

export const inspectBlogImage = async (input: Uint8Array, limits = BLOG_IMAGE_LIMITS): Promise<InspectedImage> => {
  if (input.byteLength === 0) throw new ImageRejected("EMPTY", "the file is empty")
  if (input.byteLength > limits.maxBytes)
    throw new ImageRejected("TOO_LARGE", `the file is over ${limits.maxBytes / 1024 / 1024} MB`)

  const source = Buffer.from(input)
  let meta: sharp.Metadata
  try {
    meta = await sharp(source, { animated: true }).metadata()
  } catch {
    throw new ImageRejected("NOT_AN_IMAGE", "the bytes cannot be read as an image")
  }
  const format = meta.format as ImageFormat | undefined
  if (!format || !limits.formats.includes(format))
    throw new ImageRejected("FORMAT", `format ${meta.format ?? "unknown"} is not taken (PNG, JPEG, GIF or WebP only)`)
  const width = meta.width ?? 0
  // for an animated image `height` is every frame stacked; one frame is `pageHeight`
  const height = meta.pageHeight ?? meta.height ?? 0
  if (width < 1 || height < 1) throw new ImageRejected("NO_SIZE", "the image size cannot be read")
  if (width > limits.maxEdge || height > limits.maxEdge)
    throw new ImageRejected("TOO_WIDE", `the image is over ${limits.maxEdge}x${limits.maxEdge} pixels`)

  if (format === "jpeg") {
    const out = await sharp(source).rotate().jpeg({ quality: 90, mozjpeg: true }).toBuffer({ resolveWithObject: true })
    return { format, contentType: CONTENT_TYPES.jpeg, extension: EXTENSIONS.jpeg, width: out.info.width, height: out.info.height, bytes: out.data }
  }
  const animated = format !== "png"
  const pipeline = sharp(source, { animated })
  const bytes = await (format === "png" ? pipeline.png() : format === "webp" ? pipeline.webp({ lossless: true }) : pipeline.gif()).toBuffer()
  return { format, contentType: CONTENT_TYPES[format], extension: EXTENSIONS[format], width, height, bytes }
}
