import { ExecArgs } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

import { inputArgument } from "../../workflows/utils/order-payment/refund-measure"
import { downloadImage, DownloadRefused } from "./download"
import { BLOG_IMAGE_LIMITS, ImageRejected, inspectBlogImage } from "./image-inspect"
import { NAMED_REQUESTS } from "./keres-adatok"
import { BlogImageMapping, checkedRequest, pendingImages, sha256Of, storedFilename, usableKnown } from "./mapping"

/**
 * THE OLD BLOG'S IMAGES INTO THE SHOP'S FILE STORE (task t-20261205-blog-atkoltozes, slice A; card d99794b8; TEST STOREFRONT ONLY).
 *
 *   medusa exec ./src/scripts/blog-images/run.ts <base64 of the JSON request>
 *   npx medusa exec ./src/scripts/blog-images/run.js @proba     (in the built container; or @eles: the list in `keres-adatok.ts`)
 *
 * The request (`mapping.ts`, `BlogImagesRequest`): the old site's hosts, the image list `[{ legacy_src, page?, alt? }]`, an earlier run's
 * mapping as `known` (those are skipped, so a second run continues, it does not upload twice), and `apply`.
 * WITHOUT `apply` it is a dry run: every image is downloaded and checked, nothing is stored, and its mapping entries carry an EMPTY
 * `new_url`. Given back as `known`, such an entry is not counted as done (`usableKnown`): the apply takes the image again.
 *
 * Each image: the guarded download (`download.ts`, the named hosts only), the check and re-encoding by its bytes (`image-inspect.ts`), then
 * ONE public file in the file module, named from its content (`blog-<sha256>.<ext>`). The same picture under two addresses is stored once,
 * and both addresses map to it. A refused image is reported with its reason and the run goes on.
 *
 * THE OUTPUT is on stdout, because the container's disk is not reachable from outside:
 *   BLOG_IMAGES_MAPPING <JSON list>   the mapping (with the stored `known` entries included), the loader's input; written in `finally`,
 *                                     so an unexpected error still leaves what was stored before it
 *   BLOG_IMAGES_REFUSED <JSON list>   [{ legacy_src, page, reason }]
 *   BLOG_IMAGES_MAPPING_URL <address> with apply: the same mapping stored as a public JSON file, on a short line near the end (the
 *                                     task runner keeps only the output's tail; the long mapping line may not survive it)
 *   BLOG_IMAGES_SUMMARY <JSON object> the counts, the last line
 */
/** A request named by `@<name>` (`keres-adatok.ts`): the short form that fits a scheduled task's command field (acrobot 66759). */
const namedRequest = (name: string) => {
  const request = NAMED_REQUESTS[name]
  if (!request)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `no request named @${name}; known: ${Object.keys(NAMED_REQUESTS).map((n) => "@" + n).join(", ")}`)
  return request
}

export default async function blogImages({ container, args }: ExecArgs) {
  const raw = inputArgument(args ?? [])
  if (!raw)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "no input: @proba, @eles, or the base64 of a JSON request as the one word after the script path")
  const request = checkedRequest(raw.startsWith("@") ? namedRequest(raw.slice(1)) : JSON.parse(Buffer.from(raw, "base64").toString("utf8")))
  const file = container.resolve(Modules.FILE) as unknown as {
    createFiles(data: { filename: string; mimeType: string; content: string; access: "private" | "public" }): Promise<{ id: string; url: string }>
  }

  // only the earlier entries with a stored address: a dry run's empty ones are taken again, and not repeated in the output
  const known = usableKnown(request)
  const mapping: BlogImageMapping[] = [...known]
  const refused: { legacy_src: string; page: string | null; reason: string }[] = []
  const stored = new Map<string, string>() // the stored content's sha256 -> its public address, within this run
  let downloaded = 0
  let uploaded = 0

  // the output is written in `finally`: an unexpected error (a store that fails, for one) still leaves the mapping of what was stored
  // before it, so the next run gets it as `known` instead of storing those images again (barracuda on #940)
  try {
    for (const image of pendingImages(request)) {
      try {
        const source = await downloadImage(image.legacy_src, { allowedHosts: request.allowedHosts, maxBytes: BLOG_IMAGE_LIMITS.maxBytes })
        downloaded += 1
        const inspected = await inspectBlogImage(source)
        const sha256 = sha256Of(inspected.bytes)
        let url = stored.get(sha256) ?? known.find((entry) => entry.sha256 === sha256)?.new_url ?? null
        if (!url && request.apply) {
          const created = await file.createFiles({
            filename: storedFilename(sha256, inspected.extension),
            mimeType: inspected.contentType,
            content: inspected.bytes.toString("base64"),
            access: "public",
          })
          url = created.url
          uploaded += 1
        }
        if (url) stored.set(sha256, url)
        mapping.push({
          legacy_src: image.legacy_src,
          new_url: url ?? "",
          bytes: inspected.bytes.length,
          sha256,
          alt: image.alt ?? null,
          szelesseg: inspected.width,
          magassag: inspected.height,
          tipus: inspected.contentType,
        })
      } catch (error) {
        if (!(error instanceof DownloadRefused) && !(error instanceof ImageRejected)) throw error
        refused.push({ legacy_src: image.legacy_src, page: image.page ?? null, reason: `${error.reason}: ${error.message}` })
      }
    }
  } finally {
    console.log(`BLOG_IMAGES_MAPPING ${JSON.stringify(mapping)}`)
    console.log(`BLOG_IMAGES_REFUSED ${JSON.stringify(refused)}`)
    // THE MAPPING ALSO AS A FILE, its address on one short line (barracuda on #940 v4): the scheduled task's runner keeps only the last
    // 3000 characters of the output, and the mapping line is some ten thousand for 36 images. The short lines stand last, so they
    // survive the cut. Only with apply (a dry run's mapping has no addresses); a failure here is said, and never hides the run's own error.
    if (request.apply && mapping.length > 0) {
      try {
        const saved = await file.createFiles({
          filename: `blog-mapping-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
          mimeType: "application/json",
          content: Buffer.from(JSON.stringify(mapping)).toString("base64"),
          access: "public",
        })
        console.log(`BLOG_IMAGES_MAPPING_URL ${saved.url}`)
      } catch (error) {
        console.log(`BLOG_IMAGES_MAPPING_URL none (${(error as Error)?.message ?? "the mapping file was not stored"})`)
      }
    }
    console.log(
      `BLOG_IMAGES_SUMMARY ${JSON.stringify({
        apply: request.apply === true,
        requested: request.images.length,
        known: known.length,
        downloaded,
        uploaded,
        mapped: mapping.length,
        refused: refused.length,
      })}`,
    )
  }
}
