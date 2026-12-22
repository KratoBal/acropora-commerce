import { IMAGE_DIMENSIONS } from "./image-dimensions"
import { IMAGE_DIMENSIONS_PRODUCTION } from "./image-dimensions.production"
import { IMAGE_MAP } from "./image-map"
import { IMAGE_MAP_PRODUCTION } from "./image-map.production"
import type { ImageDimensions, ImageMap } from "./plan"

export type ImageSet = { map: ImageMap; dimensions: ImageDimensions }

/** The uploaded copies of the blog images, by the file address (`MEDUSA_FILE_BACKEND_URL`) of the backend that serves them. */
export const IMAGE_SETS: Readonly<Record<string, ImageSet>> = {
  "https://commerce-stage.acropora.hu/static": { map: IMAGE_MAP, dimensions: IMAGE_DIMENSIONS },
  "https://commerce.acropora.hu/static": { map: IMAGE_MAP_PRODUCTION, dimensions: IMAGE_DIMENSIONS_PRODUCTION },
}

/** A backend with no uploaded set gets an error, never another backend's addresses. */
export const imageSetFor = (fileBackendUrl: string | undefined): ImageSet => {
  const address = (fileBackendUrl ?? "").trim().replace(/\/+$/, "")
  const set = Object.prototype.hasOwnProperty.call(IMAGE_SETS, address) ? IMAGE_SETS[address] : undefined
  if (!set)
    throw new Error(
      `no uploaded image set for MEDUSA_FILE_BACKEND_URL "${address}": the sets are for ${Object.keys(IMAGE_SETS).join(" and ")}`
    )
  return set
}
