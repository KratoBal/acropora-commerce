import type { ImageMap } from "./plan"

/**
 * The old shop's image address -> the address the file module serves the uploaded copy from (nautilus's image PR, d99794b8). Empty until that
 * mapping exists: with an empty map the import leaves every image out (a body without pictures, never a picture that would 400).
 */
export const IMAGE_MAP: ImageMap = {}
