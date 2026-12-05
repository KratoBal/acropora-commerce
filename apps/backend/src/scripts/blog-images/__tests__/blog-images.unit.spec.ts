import sharp from "sharp"

import { checkedAddress, downloadImage, DownloadRefused } from "../download"
import { ImageRejected, inspectBlogImage } from "../image-inspect"
import { checkedRequest, pendingImages, sha256Of, storedFilename } from "../mapping"
import { BLOG_IMAGE_LIST } from "../keres-adatok"
import blogImages from "../run"

/*
  THE OLD BLOG'S IMAGES (task t-20261205-blog-atkoltozes, slice A; card d99794b8). WHAT TURNS IT RED:
  - a stored image that keeps its EXIF (the GPS of a phone photo) or loses its orientation; an SVG, an empty, an over-large or an over-wide
    file taken; a format read from anything but the bytes;
  - a download from a host not on the list, through a redirect that leaves the list, from an address with a user, password or own port, or
    a body read past the cap;
  - the same old address taken twice, an address from the earlier mapping downloaded again, the same picture stored twice;
  - a dry run that stores anything; a refused image that stops the run instead of being reported.
*/
const HOST = "regi.pelda.teszt"
const solid = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: { r: 200, g: 40, b: 40 } } })

describe("inspectBlogImage", () => {
  it("re-encodes a JPEG without its EXIF (the GPS included) and turns it by its orientation", async () => {
    const source = await solid(20, 10)
      .jpeg()
      .withExif({ IFD0: { Copyright: "teszt" }, IFD3: { GPSLatitudeRef: "N" } })
      .withMetadata({ orientation: 6 })
      .toBuffer()
    expect((await sharp(source).metadata()).exif).toBeDefined()
    const out = await inspectBlogImage(source)
    const meta = await sharp(out.bytes).metadata()
    expect([out.format, out.contentType, out.extension]).toEqual(["jpeg", "image/jpeg", "jpg"])
    expect(meta.exif).toBeUndefined()
    expect(meta.orientation).toBeUndefined()
    expect([out.width, out.height, meta.width, meta.height]).toEqual([10, 20, 10, 20])
  })

  it("re-encodes a PNG and a WebP without their metadata, keeping the format", async () => {
    for (const format of ["png", "webp"] as const) {
      const source = await solid(8, 6)[format]().withExif({ IFD0: { Copyright: "teszt" } }).toBuffer()
      const out = await inspectBlogImage(source)
      expect(out.format).toBe(format)
      expect((await sharp(out.bytes).metadata()).exif).toBeUndefined()
      expect([out.width, out.height]).toEqual([8, 6])
    }
  })

  // murena 66753: the body serves the raw file, and the old site has 3024x4032 phone photos, some saved as GIF
  it("scales the stored image down to 1600 px on its longer edge, never up", async () => {
    const big = await inspectBlogImage(await solid(3024, 4032).jpeg().toBuffer())
    expect([big.width, big.height]).toEqual([1200, 1600])
    expect([(await sharp(big.bytes).metadata()).width, (await sharp(big.bytes).metadata()).height]).toEqual([1200, 1600])
    const png = await inspectBlogImage(await solid(2000, 500).png().toBuffer())
    expect([png.format, png.width, png.height]).toEqual(["png", 1600, 400])
    const small = await inspectBlogImage(await solid(300, 200).png().toBuffer())
    expect([small.width, small.height]).toEqual([300, 200])
  })

  it("stores a single-frame GIF (a photo) as a JPEG, and keeps a real animated GIF a GIF, every frame, scaled down", async () => {
    const photo = await inspectBlogImage(await solid(3024, 4032).gif().toBuffer())
    expect([photo.format, photo.contentType, photo.extension, photo.width, photo.height]).toEqual(["jpeg", "image/jpeg", "jpg", 1200, 1600])
    expect((await sharp(photo.bytes).metadata()).format).toBe("jpeg")
    const frame = (r: number) => solid(2000, 1000).png().toBuffer().then((b) => sharp(b).tint({ r, g: 0, b: 0 }).png().toBuffer())
    const animated = await sharp([await frame(255), await frame(10)], { join: { animated: true } }).gif().toBuffer()
    const out = await inspectBlogImage(animated)
    const meta = await sharp(out.bytes, { animated: true }).metadata()
    expect([out.format, out.extension, out.width, out.height]).toEqual(["gif", "gif", 1600, 800])
    expect([meta.format, meta.pages, meta.width, meta.pageHeight]).toEqual(["gif", 2, 1600, 800])
  })

  it("refuses an SVG, text, an empty file, an over-large one and an over-wide one, each with its reason", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>alert(1)</script></svg>')
    const reasons: string[] = []
    for (const [input, limits] of [
      [svg, undefined],
      [Buffer.from("nem kep"), undefined],
      [Buffer.alloc(0), undefined],
      [await solid(4, 4).png().toBuffer(), { maxBytes: 10, maxEdge: 8000, formats: ["png"] }],
      [await solid(40, 4).png().toBuffer(), { maxBytes: 1_000_000, maxEdge: 30, formats: ["png"] }],
    ] as const) {
      const error = await inspectBlogImage(input, limits as never).then(
        () => null,
        (e: unknown) => e,
      )
      expect(error).toBeInstanceOf(ImageRejected)
      reasons.push((error as ImageRejected).reason)
    }
    expect(reasons).toEqual(["FORMAT", "NOT_AN_IMAGE", "EMPTY", "TOO_LARGE", "TOO_WIDE"])
  })
})

/** A fetch stand-in by address: a status, headers and a body per URL; the calls are recorded. */
const fakeFetch = (answers: Record<string, { status?: number; headers?: Record<string, string>; body?: Uint8Array | string }>) => {
  const calls: string[] = []
  const impl = (async (input: string | URL) => {
    const url = String(input)
    calls.push(url)
    const answer = answers[url]
    if (!answer) throw new TypeError("fetch failed")
    return new Response(answer.body ?? null, { status: answer.status ?? 200, headers: answer.headers })
  }) as unknown as typeof fetch
  return { impl, calls }
}

describe("downloadImage", () => {
  const refusal = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e: unknown) => (e instanceof DownloadRefused ? e.reason : String(e)),
    )

  it("takes only the named hosts, and no address with a user, a password or its own port", () => {
    expect(checkedAddress(`https://${HOST}/kep.jpg`, [HOST.toUpperCase()]).hostname).toBe(HOST)
    for (const raw of [`https://masik.teszt/kep.jpg`, `https://user:pw@${HOST}/kep.jpg`, `https://${HOST}:8443/kep.jpg`, "ftp://x/kep", "kep.jpg"])
      expect(() => checkedAddress(raw, [HOST])).toThrow(DownloadRefused)
  })

  it("follows a redirect within the hosts, and refuses one that leaves them", async () => {
    const ok = fakeFetch({
      [`https://${HOST}/a.jpg`]: { status: 301, headers: { location: "/b.jpg" } },
      [`https://${HOST}/b.jpg`]: { body: "kep" },
    })
    expect(Buffer.from(await downloadImage(`https://${HOST}/a.jpg`, { allowedHosts: [HOST], maxBytes: 100, fetchImpl: ok.impl })).toString()).toBe("kep")
    const out = fakeFetch({ [`https://${HOST}/a.jpg`]: { status: 302, headers: { location: "http://169.254.169.254/latest" } } })
    expect(await refusal(downloadImage(`https://${HOST}/a.jpg`, { allowedHosts: [HOST], maxBytes: 100, fetchImpl: out.impl }))).toBe("HOST")
    expect(out.calls).toEqual([`https://${HOST}/a.jpg`])
  })

  it("refuses a declared or a streamed body over the cap, a non-200, and an unreachable host", async () => {
    const big = fakeFetch({
      [`https://${HOST}/d.jpg`]: { headers: { "content-length": "500" }, body: "x" },
      [`https://${HOST}/s.jpg`]: { body: "x".repeat(500) },
      [`https://${HOST}/h.jpg`]: { status: 404 },
    })
    const options = { allowedHosts: [HOST], maxBytes: 100, fetchImpl: big.impl }
    expect(await refusal(downloadImage(`https://${HOST}/d.jpg`, options))).toBe("TOO_LARGE")
    expect(await refusal(downloadImage(`https://${HOST}/s.jpg`, options))).toBe("TOO_LARGE")
    expect(await refusal(downloadImage(`https://${HOST}/h.jpg`, options))).toBe("HTTP")
    expect(await refusal(downloadImage(`https://${HOST}/n.jpg`, options))).toBe("NETWORK")
  })
})

describe("the mapping helpers", () => {
  it("takes each old address once, and none the earlier mapping already has", () => {
    const pending = pendingImages({
      allowedHosts: [HOST],
      images: [{ legacy_src: " a " }, { legacy_src: "a" }, { legacy_src: "b" }, { legacy_src: "" }, { legacy_src: "c" }],
      known: [{ legacy_src: "b", new_url: "u", bytes: 1, sha256: "s", alt: null, szelesseg: 1, magassag: 1, tipus: "image/png" }],
    })
    expect(pending.map((p) => p.legacy_src)).toEqual(["a", "c"])
  })

  it("names the stored file from the content, never from the old address", () => {
    const sha = sha256Of(Buffer.from("tartalom"))
    expect(storedFilename(sha, "jpg")).toBe(`blog-${sha.slice(0, 32)}.jpg`)
  })

  it("refuses a request without hosts or images, naming what is missing", () => {
    expect(() => checkedRequest({ images: [] })).toThrow(/allowedHosts/)
    expect(() => checkedRequest({ allowedHosts: [HOST], images: [{}] })).toThrow(/images/)
    expect(checkedRequest({ allowedHosts: [HOST], images: [], apply: "yes" }).apply).toBe(false)
  })
})

describe("the run (medusa exec)", () => {
  const realFetch = globalThis.fetch
  let lines: string[] = []
  let logSpy: jest.SpyInstance
  beforeEach(() => {
    lines = []
    logSpy = jest.spyOn(console, "log").mockImplementation((line: string) => void lines.push(line))
  })
  afterEach(() => {
    logSpy.mockRestore()
    globalThis.fetch = realFetch
  })

  const run = async (request: object, files: { filename: string; access: string }[]) => {
    const container = {
      resolve: () => ({
        createFiles: async (data: { filename: string; access: string }) => {
          files.push({ filename: data.filename, access: data.access })
          return { id: data.filename, url: `https://bolt.teszt/static/${data.filename}` }
        },
      }),
    }
    await blogImages({ container, args: [Buffer.from(JSON.stringify(request)).toString("base64")] } as never)
    const out = (tag: string) => JSON.parse(lines.find((l) => l.startsWith(`${tag} `))!.slice(tag.length + 1))
    return { mapping: out("BLOG_IMAGES_MAPPING"), refused: out("BLOG_IMAGES_REFUSED"), summary: out("BLOG_IMAGES_SUMMARY") }
  }

  const twoAddressesOnePicture = async () => {
    const png = await solid(6, 4).png().toBuffer()
    globalThis.fetch = fakeFetch({
      [`https://${HOST}/egy.png`]: { body: new Uint8Array(png) },
      [`https://${HOST}/ketto.png`]: { body: new Uint8Array(png) },
    }).impl
    return {
      allowedHosts: [HOST],
      images: [
        { legacy_src: `https://${HOST}/egy.png`, page: "/blog/a", alt: "Korall" },
        { legacy_src: `https://${HOST}/ketto.png`, page: "/blog/b" },
        { legacy_src: `https://masik.teszt/harom.png`, page: "/blog/c" },
      ],
    }
  }

  it("a dry run downloads and checks, stores nothing, and still reports", async () => {
    const files: { filename: string; access: string }[] = []
    const { mapping, refused, summary } = await run(await twoAddressesOnePicture(), files)
    expect(files).toEqual([])
    expect(mapping.map((m: { new_url: string }) => m.new_url)).toEqual(["", ""])
    expect(refused).toEqual([{ legacy_src: `https://masik.teszt/harom.png`, page: "/blog/c", reason: "HOST: host masik.teszt is not on the list" }])
    expect(summary).toEqual({ apply: false, requested: 3, known: 0, downloaded: 2, uploaded: 0, mapped: 2, refused: 1 })
  })

  it("with apply, the same picture under two addresses is ONE public file, and both addresses map to it", async () => {
    const files: { filename: string; access: string }[] = []
    const { mapping, summary } = await run({ ...(await twoAddressesOnePicture()), apply: true }, files)
    const images = files.filter((f) => !f.filename.startsWith("blog-mapping-"))
    expect(images).toHaveLength(1)
    expect(images[0].access).toBe("public")
    files.splice(0, files.length, ...images)
    expect(files[0].filename).toMatch(/^blog-[0-9a-f]{32}\.png$/)
    expect(new Set(mapping.map((m: { new_url: string }) => m.new_url)).size).toBe(1)
    expect(mapping[0]).toMatchObject({ legacy_src: `https://${HOST}/egy.png`, alt: "Korall", szelesseg: 6, magassag: 4, tipus: "image/png" })
    expect(summary.uploaded).toBe(1)
  })

  // barracuda on #940: the natural order is a dry run, then apply with the dry run's output as `known`; its empty new_url must not count
  it("a dry run's output given back as known does not stop the apply: the images are stored, and no empty address is left", async () => {
    const request = await twoAddressesOnePicture()
    const dry = await run(request, [])
    lines = []
    const files: { filename: string; access: string }[] = []
    const { mapping, summary } = await run({ ...request, known: dry.mapping, apply: true }, files)
    expect(files.filter((f) => !f.filename.startsWith("blog-mapping-"))).toHaveLength(1)
    expect(summary).toMatchObject({ downloaded: 2, uploaded: 1, mapped: 2 })
    expect(mapping.map((m: { legacy_src: string }) => m.legacy_src)).toEqual([`https://${HOST}/egy.png`, `https://${HOST}/ketto.png`])
    expect(mapping.every((m: { new_url: string }) => m.new_url.startsWith("https://"))).toBe(true)
  })

  // barracuda on #940 (b): an unexpected error must not lose the mapping of what was already stored
  it("an unexpected error still prints what was stored before it, and the error is not swallowed", async () => {
    const request = { ...(await twoAddressesOnePicture()), apply: true }
    const png2 = await solid(7, 5).png().toBuffer()
    globalThis.fetch = fakeFetch({
      [`https://${HOST}/egy.png`]: { body: new Uint8Array(await solid(6, 4).png().toBuffer()) },
      [`https://${HOST}/ketto.png`]: { body: new Uint8Array(png2) },
    }).impl
    let calls = 0
    const container = {
      resolve: () => ({
        createFiles: async (data: { filename: string }) => {
          calls += 1
          if (calls === 2) throw new Error("a tarolo nem valaszol")
          return { id: data.filename, url: `https://bolt.teszt/static/${data.filename}` }
        },
      }),
    }
    await expect(
      blogImages({ container, args: [Buffer.from(JSON.stringify(request)).toString("base64")] } as never),
    ).rejects.toThrow("a tarolo nem valaszol")
    const mapping = JSON.parse(lines.find((l) => l.startsWith("BLOG_IMAGES_MAPPING "))!.slice("BLOG_IMAGES_MAPPING ".length))
    expect(mapping.map((m: { legacy_src: string }) => m.legacy_src)).toEqual([`https://${HOST}/egy.png`])
  })

  // acrobot 66759: the scheduled task's command field is short, so the request can be named instead of sent
  it("@proba and @eles name the bundled list (36 images, shop.acropora.hu); an unknown name stops with the known ones", async () => {
    globalThis.fetch = fakeFetch({}).impl // every download fails: only the request's shape is measured here
    const runNamed = async (name: string) => {
      lines = []
      await blogImages({ container: { resolve: () => ({}) }, args: [name] } as never)
      return JSON.parse(lines.find((l) => l.startsWith("BLOG_IMAGES_SUMMARY "))!.slice("BLOG_IMAGES_SUMMARY ".length))
    }
    expect(await runNamed("@proba")).toMatchObject({ apply: false, requested: 36, uploaded: 0, refused: 36 })
    expect(await runNamed("@eles")).toMatchObject({ apply: true, requested: 36, uploaded: 0 })
    await expect(blogImages({ container: { resolve: () => ({}) }, args: ["@nincs"] } as never)).rejects.toThrow(/@proba, @eles/)
    expect(BLOG_IMAGE_LIST.every((i) => new URL(i.legacy_src).hostname === "shop.acropora.hu")).toBe(true)
  })

  // barracuda on #940 v4: the task runner keeps only the output's last 3000 characters, and the mapping line is far longer
  it("with apply, the mapping is also stored as a public JSON file, its address on a short line before the summary", async () => {
    const stored: { filename: string; mimeType: string; content: string; access: string }[] = []
    const container = {
      resolve: () => ({
        createFiles: async (data: { filename: string; mimeType: string; content: string; access: string }) => {
          stored.push(data)
          return { id: data.filename, url: `https://bolt.teszt/static/${data.filename}` }
        },
      }),
    }
    const request = { ...(await twoAddressesOnePicture()), apply: true }
    await blogImages({ container, args: [Buffer.from(JSON.stringify(request)).toString("base64")] } as never)
    const mappingFile = stored.find((f) => f.filename.startsWith("blog-mapping-"))!
    expect([mappingFile.mimeType, mappingFile.access]).toEqual(["application/json", "public"])
    const fromFile = JSON.parse(Buffer.from(mappingFile.content, "base64").toString("utf8"))
    const fromLine = JSON.parse(lines.find((l) => l.startsWith("BLOG_IMAGES_MAPPING "))!.slice("BLOG_IMAGES_MAPPING ".length))
    expect(fromFile).toEqual(fromLine)
    const tail = lines.slice(-2)
    expect(tail[0]).toBe(`BLOG_IMAGES_MAPPING_URL https://bolt.teszt/static/${mappingFile.filename}`)
    expect(tail[1]).toMatch(/^BLOG_IMAGES_SUMMARY /)
    expect(tail.join("\n").length).toBeLessThan(600)
  })

  it("a dry run stores no mapping file", async () => {
    const files: { filename: string; access: string }[] = []
    await run(await twoAddressesOnePicture(), files)
    expect(files).toEqual([])
    expect(lines.some((l) => l.startsWith("BLOG_IMAGES_MAPPING_URL"))).toBe(false)
  })

  it("an address the earlier mapping has is neither downloaded nor stored again, and stays in the output", async () => {
    const files: { filename: string; access: string }[] = []
    const request = await twoAddressesOnePicture()
    const known = [{ legacy_src: `https://${HOST}/egy.png`, new_url: "https://bolt.teszt/static/regi.png", bytes: 1, sha256: "x", alt: null, szelesseg: 6, magassag: 4, tipus: "image/png" }]
    const { mapping, summary } = await run({ ...request, images: request.images.slice(0, 1), known, apply: true }, files)
    // no image stored again; only the mapping file (the known entries, so the address survives the output's cut)
    expect(files.map((f) => f.filename.startsWith("blog-mapping-"))).toEqual([true])
    expect(summary).toMatchObject({ downloaded: 0, uploaded: 0, mapped: 1 })
    expect(mapping).toEqual(known)
  })
})
