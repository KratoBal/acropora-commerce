import { createServer, ServerResponse, type IncomingMessage } from "node:http"
import type { AddressInfo } from "node:net"

import { HSTS_VALUE, installHsts } from "../hsts"

/*
  HSTS ON EVERY ANSWER (K21 B4). WHAT TURNS THIS RED: an answer without the header (an implicit `res.end`, an explicit `writeHead`, an
  error status, an Express-style JSON answer); `preload` in the value; a route's own HSTS overwritten or doubled; installing twice
  wrapping twice. A real node:http server, so the patch is measured where Medusa's answers are written.
*/
const fresh = () => {
  // a private copy of the prototype, so the patch does not leak into the other tests of the process
  class Res extends ServerResponse {}
  installHsts(Res.prototype)
  return Res
}

const serve = async (Res: typeof ServerResponse, handler: (req: IncomingMessage, res: ServerResponse) => void) => {
  const server = createServer({ ServerResponse: Res as never }, handler)
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()))
  const { port } = server.address() as AddressInfo
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/x`)
    return { status: answer.status, hsts: answer.headers.get("strict-transport-security") }
  } finally {
    await new Promise<void>((r) => server.close(() => r()))
  }
}

describe("installHsts", () => {
  it("the value is one year with subdomains, without preload", () => {
    expect(HSTS_VALUE).toBe("max-age=31536000; includeSubDomains")
    expect(HSTS_VALUE).not.toMatch(/preload/)
  })

  it("an implicit end, an explicit writeHead, an error status and a JSON answer all carry the header", async () => {
    const Res = fresh()
    expect(await serve(Res, (_q, res) => res.end("OK"))).toEqual({ status: 200, hsts: HSTS_VALUE })
    expect(await serve(Res, (_q, res) => { res.writeHead(201, { "content-type": "text/plain" }); res.end() })).toEqual({ status: 201, hsts: HSTS_VALUE })
    expect(await serve(Res, (_q, res) => { res.statusCode = 404; res.end() })).toEqual({ status: 404, hsts: HSTS_VALUE })
    expect(await serve(Res, (_q, res) => { res.setHeader("content-type", "application/json"); res.end("{}") })).toEqual({ status: 200, hsts: HSTS_VALUE })
  })

  it("a route's own HSTS stays as it set it, not doubled", async () => {
    const Res = fresh()
    expect(await serve(Res, (_q, res) => { res.setHeader("Strict-Transport-Security", "max-age=60"); res.end() })).toEqual({ status: 200, hsts: "max-age=60" })
  })

  it("installing twice wraps once", async () => {
    class Res extends ServerResponse {}
    installHsts(Res.prototype)
    const once = Res.prototype.writeHead
    installHsts(Res.prototype)
    expect(Res.prototype.writeHead).toBe(once)
    expect(await serve(Res, (_q, res) => res.end())).toEqual({ status: 200, hsts: HSTS_VALUE })
  })

  it("without the patch there is no header (the test can see a missing one)", async () => {
    class Plain extends ServerResponse {}
    expect(await serve(Plain, (_q, res) => res.end())).toEqual({ status: 200, hsts: null })
  })
})
