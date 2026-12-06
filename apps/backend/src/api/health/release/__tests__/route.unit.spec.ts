import { GET } from "../route"

/**
 * Security Baseline B13: the release route reports the uid the server process runs as, so "not root" is measured on
 * the running container (the entrypoint switches to `node` with setpriv). WHAT TURNS THIS RED: the field dropped, or a
 * constant instead of the process's own uid.
 */
describe("GET /health/release", () => {
  const call = async () => {
    let body: any
    const res = { json: (b: unknown) => (body = b) } as any
    await GET({} as any, res)
    return body
  }

  it("reports the uid the server process runs as", async () => {
    const uid = jest.spyOn(process, "getuid").mockReturnValue(1000)
    try {
      expect((await call()).process).toEqual({ uid: 1000 })
      uid.mockReturnValue(0)
      expect((await call()).process).toEqual({ uid: 0 })
    } finally {
      uid.mockRestore()
    }
  })

  it("keeps the release and the Medusa version next to it", async () => {
    const body = await call()
    expect(body.status).toBe("ok")
    expect(body).toHaveProperty("release")
    expect(body).toHaveProperty("medusa.version")
  })
})
