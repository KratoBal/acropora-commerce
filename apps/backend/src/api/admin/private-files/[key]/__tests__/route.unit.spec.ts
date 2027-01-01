import { Modules } from "@medusajs/framework/utils"

import { GET } from "../route"

/*
  WHAT TURNS THIS RED: a key that is not an export's reaching the file module (a picture, a path); an export opened as a page instead of a download, or
  kept by a browser or a proxy; a read that failed for another reason answered as "gone".
*/
const ask = async (key: string, getAsBuffer = jest.fn(async (_key: string) => Buffer.from("a;b"))) => {
  const headers: Record<string, string> = {}
  let sent: unknown
  const res = {
    setHeader: (name: string, value: string) => (headers[name] = value),
    status: () => res,
    send: (body: unknown) => (sent = body),
  }
  const scope = { resolve: (name: string) => (name === Modules.FILE ? { getAsBuffer } : undefined) }
  await GET({ params: { key }, scope } as never, res as never)
  return { headers, sent, getAsBuffer }
}

describe("GET /admin/private-files/:key", () => {
  it("an export: a download under its own name, kept nowhere", async () => {
    const { headers, sent, getAsBuffer } = await ask("private-1766000000001-1766000000000-customer-exports.csv")
    expect(getAsBuffer).toHaveBeenCalledWith("private-1766000000001-1766000000000-customer-exports.csv")
    expect(String(sent)).toBe("a;b")
    expect(headers).toEqual({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="customer-exports.csv"',
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    })
  })

  it("a name with other characters stays inside the header", async () => {
    const { headers } = await ask('private-1-Vevő "x"\r\n.bin')
    expect(headers["Content-Disposition"]).toBe('attachment; filename="Vev___x___.bin"')
    expect(headers["Content-Type"]).toBe("application/octet-stream")
  })

  it.each(["1766-kep.jpg", "problem-reports/a/private-1.jpg", "private-/../x", "..", ""])("%s is not an export: not found, and nothing is read", async (key) => {
    const getAsBuffer = jest.fn()
    await expect(ask(key, getAsBuffer)).rejects.toMatchObject({ type: "not_found" })
    expect(getAsBuffer).not.toHaveBeenCalled()
  })

  it("a file that is gone says so; another failure is not called gone", async () => {
    const failing = (code: string) => jest.fn(async () => Promise.reject(Object.assign(new Error(code), { code })))
    await expect(ask("private-1-a.csv", failing("ENOENT"))).rejects.toMatchObject({ type: "not_found" })
    await expect(ask("private-1-a.csv", failing("EACCES"))).rejects.toThrow("EACCES")
  })
})
