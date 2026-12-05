import { createHash } from "node:crypto"

import { MedusaError } from "@medusajs/framework/utils"

/**
 * THE IMAGE MAPPING the blog loader reads (task t-20261205-blog-atkoltozes; the shape agreed with murena, 66731): one entry per old image
 * address, with the new public address the loader puts into the article's `<img src>`.
 */
export interface BlogImageMapping {
  legacy_src: string
  new_url: string
  bytes: number
  sha256: string
  alt: string | null
  szelesseg: number
  magassag: number
  tipus: string
}

/** One image to take over: the old address, the page it was found on (for the report), and its alt text if the extractor had one. */
export interface BlogImageInput {
  legacy_src: string
  page?: string
  alt?: string | null
}

export interface BlogImagesRequest {
  /** The old site's hosts the images may come from (exact host names). */
  allowedHosts: string[]
  images: BlogImageInput[]
  /** The mapping of an earlier run: an address already mapped is not downloaded or uploaded again. */
  known?: BlogImageMapping[]
  /** Without it the run downloads and checks, but stores nothing (the dry run). */
  apply?: boolean
}

export const sha256Of = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex")

/** The stored name: from the CONTENT, never from the old address (a name from a scraped page is untrusted, and the same image twice is one file). */
export const storedFilename = (sha256: string, extension: string): string => `blog-${sha256.slice(0, 32)}.${extension}`

/**
 * The earlier mapping's entries that are really done: a stored address in `new_url`. A DRY RUN's entries carry an empty one, and the natural
 * order is a dry run first, then `apply` with that output given back as `known` (barracuda on #940): counted as done, they would make the
 * apply skip every image and leave the loader `<img src="">`. So an entry without an address is not known; its image is taken again.
 */
export const usableKnown = (request: BlogImagesRequest): BlogImageMapping[] =>
  (request.known ?? []).filter((entry) => typeof entry?.new_url === "string" && entry.new_url.trim() !== "")

/**
 * The work list from the request: each old address once (the same picture in two articles is taken once), without the ones the earlier
 * mapping has really stored. The order is the request's, so a report reads in the same order as the input.
 */
export const pendingImages = (request: BlogImagesRequest): BlogImageInput[] => {
  const known = new Set(usableKnown(request).map((entry) => entry.legacy_src))
  const seen = new Set<string>()
  const pending: BlogImageInput[] = []
  for (const image of request.images) {
    const src = image.legacy_src.trim()
    if (!src || known.has(src) || seen.has(src)) continue
    seen.add(src)
    pending.push({ ...image, legacy_src: src })
  }
  return pending
}

/** Validates the decoded request: names what is wrong, never echoes the input back. */
export const checkedRequest = (raw: unknown): BlogImagesRequest => {
  if (!raw || typeof raw !== "object") throw new MedusaError(MedusaError.Types.INVALID_DATA, "the input is not a JSON object")
  const request = raw as Partial<BlogImagesRequest>
  if (!Array.isArray(request.allowedHosts) || request.allowedHosts.length === 0 || !request.allowedHosts.every((h) => typeof h === "string" && h.trim()))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "allowedHosts must be a non-empty list of host names")
  if (!Array.isArray(request.images) || !request.images.every((i) => i && typeof i.legacy_src === "string"))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "images must be a list of { legacy_src }")
  if (request.known !== undefined && !Array.isArray(request.known)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "known must be a list, or left out")
  return {
    allowedHosts: request.allowedHosts.map((h) => h.trim()),
    images: request.images,
    known: request.known ?? [],
    apply: request.apply === true,
  }
}
