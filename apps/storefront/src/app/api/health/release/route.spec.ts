import { afterEach, describe, expect, it, vi } from "vitest"

import { dynamic, GET } from "./route"

const VALID = "cf8472e1a2b3c4d5e6f708192a3b4c5d6e7f8091"

describe("GET /api/health/release", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  /**
   * WHAT WOULD MAKE THIS FAIL: dropping the export, or changing it to a static
   * mode. Either lets `next build` bake in the builder stage's answer, where
   * neither variable exists, and serve that answer forever.
   */
  /**
   * Security Baseline B13: the server's uid is readable from outside, so "not root" is measured on the running
   * container. WHAT WOULD MAKE THIS FAIL: the field dropped, or a constant instead of the process's own uid.
   */
  it("reports the uid the server process runs as", async () => {
    const uid = vi.spyOn(process, "getuid").mockReturnValue(1000)
    try {
      expect((await GET().json()).process).toEqual({ uid: 1000 })
      uid.mockReturnValue(0)
      expect((await GET().json()).process).toEqual({ uid: 0 })
    } finally {
      uid.mockRestore()
    }
  })

  it("is rendered per request, never at build time", () => {
    expect(dynamic).toBe("force-dynamic")
  })

  /**
   * Read at REQUEST time: the variable is set after the module was imported,
   * so a module-level read would miss it and this would answer null.
   */
  it("answers with the runtime SOURCE_COMMIT when the image says 'unknown'", async () => {
    vi.stubEnv("APP_GIT_SHA", "unknown")
    vi.stubEnv("SOURCE_COMMIT", VALID)

    const body = await GET().json()

    expect(body).toEqual({
      status: "ok",
      release: {
        commit: VALID,
        short: "cf8472e1a2b3",
        source: "SOURCE_COMMIT",
        reported: "unknown",
        reported_runtime: VALID,
      },
      process: { uid: process.getuid?.() ?? null },
    })
  })
})
