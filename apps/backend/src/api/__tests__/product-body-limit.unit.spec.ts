import { createServer, type Server } from "http"
import { createRequire } from "module"
import type { AddressInfo } from "net"
import { dirname, join } from "path"

import middlewares from "../middlewares"

/**
 * A PRODUCT WITH TWO FULL DESCRIPTIONS MUST GET IN.
 *
 * The Acropora OS allows 20 000 characters in each of a product's two texts,
 * and sends each of them twice: joined in `description`, and on its own in
 * `metadata`. Over the default 100 kB the whole product update fails, not only
 * its text. The requests here go through the framework's OWN body parser, with
 * the limits our middlewares file declares, so what is asserted is the parsed
 * body and not a setting.
 *
 * WHAT TURNS IT RED: a limit missing from either product route, or one too
 * small for the largest pair of texts the OS lets through.
 */

const http = dirname(require.resolve("@medusajs/framework/http"))
const fromFramework = createRequire(join(http, "index.js"))
const express = fromFramework("express")
const { createBodyParserMiddlewaresStack } = fromFramework("./middlewares/bodyparser")
const { RoutesFinder, preloadPathToRegexp } = fromFramework("./routes-finder")

/** The OS's limit for one text (`PRODUCT_DESCRIPTION_MAX_LENGTH`). */
const OS_TEXT_LIMIT = 20_000
// three bytes each in UTF-8, the widest a character of these texts gets per unit of length
const short = "–".repeat(OS_TEXT_LIMIT)
const long = "€".repeat(OS_TEXT_LIMIT)
const product = {
  title: "Teszt",
  description: `${short}\n${long}`,
  metadata: { unas_short_description: short, unas_long_description: long },
}

describe("the body limit of the product routes", () => {
  let server: Server
  const send = (path: string) =>
    fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(product),
    })

  beforeAll(async () => {
    await preloadPathToRegexp()
    const limits = (middlewares.routes ?? [])
      .filter((route) => route.bodyParser !== undefined)
      .map((route) => ({ matcher: route.matcher, methods: route.methods, config: route.bodyParser }))
    const app = express()
    app.use("/", createBodyParserMiddlewaresStack("/", new RoutesFinder(limits)))
    app.use((req: any, res: any) => res.json({ length: req.body.description?.length ?? null }))
    app.use((error: any, _req: any, res: any, _next: any) => res.status(error.status ?? 500).json({ type: error.type }))
    server = createServer(app)
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  })
  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())))

  it("measures a body that the default limit refuses", async () => {
    expect(Buffer.byteLength(JSON.stringify(product))).toBeGreaterThan(200_000)
    const refused = await send("/admin/collections")
    expect(refused.status).toBe(413)
    expect(await refused.json()).toEqual({ type: "entity.too.large" })
  })

  it.each(["/admin/products", "/admin/products/prod_01TEST"])("lets it in on %s, whole", async (path) => {
    const taken = await send(path)
    expect(taken.status).toBe(200)
    expect(await taken.json()).toEqual({ length: 2 * OS_TEXT_LIMIT + 1 })
  })
})
