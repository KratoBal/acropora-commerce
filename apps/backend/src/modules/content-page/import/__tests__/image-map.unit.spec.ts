import { IMPORT_ROWS } from "../data"
import { IMAGE_SETS, imageSetFor } from "../image-set"
import { planImport } from "../plan"

/** The img sources of the committed bodies, each once. */
const bodySources = (): Set<string> => {
  const sources = new Set<string>()
  for (const row of IMPORT_ROWS) {
    for (const match of row.body_html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/gi)) sources.add(match[1])
  }
  return sources
}

const STAGE = "https://commerce-stage.acropora.hu/static"
const PRODUCTION = "https://commerce.acropora.hu/static"

/** The file name without the host and the upload timestamp: the content hash and the extension. */
const contentName = (url: string): string | undefined => /\/\d+-(blog-[0-9a-f]{32}\.[a-z]+)$/.exec(url)?.[1]

/**
 * THE IMAGE SETS the import reads (tasks t-20261205-blog-atkoltozes, commerce-tartalmi-oldalak-eles-20261222). The loader drops an image the
 * map does not know, ON PURPOSE (never an image that would 400), so a missing key silently takes a picture off a page. WHAT TURNS IT RED: a
 * body image without a key in either set (leaving an image out is said by editing the map or the extractor, not by omission); a key that is
 * no body's image; a value that is not a stored address of THAT set's file module; a stored address without a size.
 */
describe.each([STAGE, PRODUCTION])("the image set of %s", (address) => {
  const { map, dimensions } = imageSetFor(address)

  it("maps every img source of the committed bodies", () => {
    const missing = [...bodySources()].filter((source) => !map[source])
    expect(missing).toEqual([])
  })

  it("holds no key that is not an img source of a body", () => {
    const sources = bodySources()
    expect(Object.keys(map).filter((key) => !sources.has(key))).toEqual([])
  })

  it("points every image at a stored file of its own backend", () => {
    const stored = (url: string) => url.startsWith(`${address}/`) && contentName(url) !== undefined
    expect(Object.values(map).filter((url) => !stored(url))).toEqual([])
  })

  it("leaves no image out and every body image carries its size", () => {
    const plans = planImport(IMPORT_ROWS, map, dimensions)
    expect(plans.filter((plan) => plan.images_dropped > 0).map((plan) => plan.source_key)).toEqual([])
    for (const plan of plans)
      for (const tag of plan.input.body_html.match(/<img\b[^>]*>/g) ?? [])
        expect(tag).toMatch(/\swidth="\d+"\sheight="\d+"/)
  })

  it("has a size for every stored image and for nothing else", () => {
    expect(new Set(Object.keys(dimensions))).toEqual(new Set(Object.values(map)))
  })
})

describe("the two image sets", () => {
  it("serve the same file, at the same size, for every old address", () => {
    const stage = IMAGE_SETS[STAGE]
    const production = IMAGE_SETS[PRODUCTION]
    for (const source of bodySources()) {
      expect(contentName(production.map[source])).toBe(contentName(stage.map[source]))
      expect(production.dimensions[production.map[source]]).toEqual(stage.dimensions[stage.map[source]])
    }
  })

  it("are picked by the file address, with or without the trailing slash", () => {
    expect(imageSetFor(`${PRODUCTION}/`)).toBe(IMAGE_SETS[PRODUCTION])
    expect(imageSetFor(` ${STAGE} `)).toBe(IMAGE_SETS[STAGE])
  })

  it("refuse a backend that has no set", () => {
    for (const address of [undefined, "", "http://localhost:9000/static", "https://commerce.acropora.hu", "constructor"])
      expect(() => imageSetFor(address)).toThrow("no uploaded image set")
  })
})
