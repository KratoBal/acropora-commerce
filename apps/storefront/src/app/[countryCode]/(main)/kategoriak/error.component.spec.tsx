// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({
  useParams: () => ({ countryCode: "en-hu" }),
  usePathname: () => "/en-hu/kategoriak",
}))

import KategoriakHiba from "./error"

afterEach(cleanup)

/** WHAT TURNS IT RED: an empty grid or no search when there is no good copy, or the stale-release case losing its reload. */
describe("kategoriak/error", () => {
  it("says why and offers the search in the page's language", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    render(<KategoriakHiba error={new Error("502")} reset={() => {}} />)
    expect(screen.getByTestId("kategoriak-hiba").textContent).toContain(
      "The categories did not load just now; try again in a minute.",
    )
    expect(screen.getByRole("search").getAttribute("action")).toBe(
      "/en-hu/store",
    )
  })

  it("leaves a page of an older release to the general boundary", () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const elavult = new Error('Server Action "abc" was not found on the server')
    render(<KategoriakHiba error={elavult} reset={() => {}} />)
    expect(screen.queryByTestId("kategoriak-hiba")).toBeNull()
  })
})
