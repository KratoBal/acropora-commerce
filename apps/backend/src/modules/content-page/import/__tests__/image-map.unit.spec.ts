import { IMPORT_ROWS } from "../data"
import { IMAGE_MAP } from "../image-map"
import { planImport } from "../plan"

/** The img sources of the committed bodies, each once. */
const bodySources = (): Set<string> => {
  const sources = new Set<string>()
  for (const row of IMPORT_ROWS) {
    for (const match of row.body_html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/gi)) sources.add(match[1])
  }
  return sources
}

const STORED = /^https:\/\/commerce-stage\.acropora\.hu\/static\/[A-Za-z0-9._-]+\.(jpg|png|webp|gif)$/

/**
 * THE IMAGE MAP the import reads (task t-20261205-blog-atkoltozes). The loader drops an image the map does not know, ON PURPOSE (never an
 * image that would 400), so a missing key silently takes a picture off a page. WHAT TURNS IT RED: a body image without a key (full coverage
 * is required, murena 66789: leaving an image out is said by editing the map or the extractor, not by omission); a key that is no body's
 * image (a stale or mistyped entry); a value that is not a stored address on the test backend's file module.
 */
describe("IMAGE_MAP", () => {
  it("maps every img source of the committed bodies", () => {
    const missing = [...bodySources()].filter((source) => !IMAGE_MAP[source])
    expect(missing).toEqual([])
  })

  it("holds no key that is not an img source of a body", () => {
    const sources = bodySources()
    expect(Object.keys(IMAGE_MAP).filter((key) => !sources.has(key))).toEqual([])
  })

  it("points every image at a stored file on the test backend", () => {
    expect(Object.values(IMAGE_MAP).filter((url) => !STORED.test(url))).toEqual([])
  })

  it("leaves no image out when the import is planned with it", () => {
    const dropped = planImport(IMPORT_ROWS, IMAGE_MAP).filter((plan) => plan.images_dropped > 0).map((plan) => plan.source_key)
    expect(dropped).toEqual([])
  })
})
