/**
 * THE QUERY PARSER'S INPUT LIMITS THROUGH MEDUSA'S OWN LOADER (card c61d005f): the first middleware of `dist/loaders/api.js`
 * parses every request's query; this test takes that very function and runs it. Medusa sets the limit itself since 2.25.4.
 */
import path from "node:path"

const loader = require(path.join(path.dirname(require.resolve("@medusajs/medusa/package.json")), "dist", "loaders", "api.js")).default

const queryOf = async (url: string) => {
  const used: ((req: { url: string; query?: any }, res: unknown, next: () => void) => void)[] = []
  const container = {
    resolve: () => {
      throw new Error("only the parser is wanted")
    },
  }
  await loader({ app: { use: (fn: (typeof used)[number]) => used.push(fn) }, container, plugins: [] }).catch(() => {})
  const req: { url: string; query?: any } = { url }
  used[0](req, {}, () => {})
  return req.query
}

describe("the query parser's array index", () => {
  it("above the limit is an object key", async () => {
    expect((await queryOf("/x?a[1001]=y")).a).toEqual({ "1001": "y" })
  })

  it("lists are parsed as lists", async () => {
    expect((await queryOf("/store/products?id[0]=a&id[1]=b")).id).toEqual(["a", "b"])
    expect((await queryOf("/store/products?id[]=a&id[]=b&limit=2")).id).toEqual(["a", "b"])
    const many = Array.from({ length: 300 }, (_, i) => `id[]=${i}`).join("&")
    expect((await queryOf(`/store/products?${many}`)).id).toHaveLength(300)
    expect((await queryOf("/store/products?fields=id,title")).fields).toBe("id,title")
  })
})
